// Remote HTTP provider protocol (docs/10 provider.md §3.2, §7, §17): signed POST per operation,
// strict timeout, contract-validated output, and a scoped callback token.
import { type ContractDefinition, ProviderError } from "../contracts/types.ts"
import { privateHost } from "../lib/url-guard.ts"
import { issueCallbackToken } from "./callback-token.ts"
import { signBody } from "./signing.ts"

export const REMOTE_TIMEOUT_MS = 3000
export const MAX_REMOTE_RESPONSE_BYTES = 256 * 1024

export interface RemoteCallOptions {
  /** Caller-supplied idempotency key; otherwise a random UUID is generated per call. */
  idempotencyKey?: string
  /**
   * Marks a conformance probe (`X-WA-Conformance: 1`): providers must validate and return a
   * valid output without side effects or callbacks. The header is not covered by the body
   * signature; providers must still verify `X-WA-Signature` (the header alone grants nothing).
   */
  conformance?: boolean
}

export type RemoteOperationImpl = (input: unknown, options?: RemoteCallOptions) => Promise<unknown>
export type RemoteProviderImpl<C extends ContractDefinition> = {
  [K in keyof C["operations"]]: RemoteOperationImpl
}

export interface RemoteImplOptions {
  endpoint: string
  secret: string
  fetch?: typeof fetch
  allowInsecureLocal?: boolean
  /** Active encryption key used to issue the scoped callback token when present. */
  callbackKey?: string
  /** Provider id placed in the callback token when present. */
  providerId?: string
}

function isLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "")
  return host === "localhost" || host === "127.0.0.1" || host === "::1"
}

/** Remote endpoints are https public hosts; http loopback is allowed only for tests. */
export function assertRemoteEndpoint(
  raw: string,
  options: { allowInsecureLocal?: boolean } = {},
): URL {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new ProviderError("PROVIDER_UNAVAILABLE", "Invalid provider endpoint")
  }
  if (url.username || url.password) {
    throw new ProviderError("PROVIDER_UNAVAILABLE", "Invalid provider endpoint")
  }
  const local = isLocalHostname(url.hostname)
  const insecureLocal = options.allowInsecureLocal === true && url.protocol === "http:" && local
  if (url.protocol !== "https:" && !insecureLocal) {
    throw new ProviderError("PROVIDER_UNAVAILABLE", "Provider endpoint must use https")
  }
  if (privateHost(url.hostname) && !(options.allowInsecureLocal === true && local)) {
    throw new ProviderError("PROVIDER_UNAVAILABLE", "Provider endpoint must be public")
  }
  return url
}

function isTimeoutError(error: unknown, signal: AbortSignal): boolean {
  if (signal.aborted) return true
  if (error && typeof error === "object" && "name" in error) {
    const name = (error as { name?: unknown }).name
    return name === "TimeoutError" || name === "AbortError"
  }
  return false
}

async function readLimited(response: Response): Promise<string> {
  const lengthHeader = response.headers.get("content-length")
  if (lengthHeader) {
    const length = Number(lengthHeader)
    if (Number.isFinite(length) && length > MAX_REMOTE_RESPONSE_BYTES) {
      throw new ProviderError("PROVIDER_BAD_RESPONSE", "Provider response is too large")
    }
  }
  if (!response.body) return response.text()
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (value) {
        total += value.byteLength
        if (total > MAX_REMOTE_RESPONSE_BYTES) {
          await reader.cancel()
          throw new ProviderError("PROVIDER_BAD_RESPONSE", "Provider response is too large")
        }
        chunks.push(value)
      }
    }
  } finally {
    reader.releaseLock()
  }
  const merged = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }
  return new TextDecoder().decode(merged)
}

function badResponse(message: string, cause?: unknown): ProviderError {
  return new ProviderError("PROVIDER_BAD_RESPONSE", message, cause ? { cause } : undefined)
}

/** Builds an implementation that calls `POST <endpoint>/<operation>` for each contract operation. */
export function remoteImpl<C extends ContractDefinition>(
  contract: C,
  options: RemoteImplOptions,
): RemoteProviderImpl<C> {
  const url = assertRemoteEndpoint(options.endpoint, {
    allowInsecureLocal: options.allowInsecureLocal,
  })
  const base = url.toString().replace(/\/+$/, "")
  const doFetch = options.fetch ?? fetch
  const impl: Record<string, RemoteOperationImpl> = {}

  for (const [operationName, operation] of Object.entries(contract.operations)) {
    impl[operationName] = async (input: unknown, callOptions?: RemoteCallOptions) => {
      const parsedInput = operation.input.safeParse(input)
      if (!parsedInput.success) throw parsedInput.error
      const body = JSON.stringify(parsedInput.data)
      const timestamp = Math.floor(Date.now() / 1000)
      const signature = await signBody(options.secret, timestamp, body)
      const idempotencyKey = callOptions?.idempotencyKey ?? crypto.randomUUID()
      const conformance = callOptions?.conformance === true
      const headers: Record<string, string> = {
        "content-type": "application/json",
        "X-WA-Signature": `t=${timestamp},v1=${signature}`,
        "X-WA-Idempotency-Key": idempotencyKey,
      }
      if (conformance) headers["X-WA-Conformance"] = "1"
      if (!conformance && options.callbackKey && options.providerId) {
        headers["X-WA-Callback-Token"] = await issueCallbackToken(options.callbackKey, {
          providerId: options.providerId,
          permissions: ["log"],
          ttl: 300,
        })
      }
      const signal = AbortSignal.timeout(REMOTE_TIMEOUT_MS)
      let response: Response
      try {
        response = await doFetch(`${base}/${operationName}`, {
          method: "POST",
          redirect: "manual",
          signal,
          headers,
          body,
        })
      } catch (error) {
        if (isTimeoutError(error, signal)) {
          throw new ProviderError("PROVIDER_TIMEOUT", "Provider request timed out")
        }
        throw new ProviderError("PROVIDER_UNAVAILABLE", "Provider request failed", {
          cause: error,
        })
      }

      if (response.status >= 300 && response.status < 400) {
        throw badResponse("Provider redirected the request")
      }
      if (response.status >= 500) {
        throw new ProviderError("PROVIDER_UNAVAILABLE", `Provider returned ${response.status}`)
      }
      if (!response.ok) {
        throw badResponse(`Provider returned ${response.status}`)
      }

      let text: string
      try {
        text = await readLimited(response)
      } catch (error) {
        if (error instanceof ProviderError) throw error
        if (isTimeoutError(error, signal)) {
          throw new ProviderError("PROVIDER_TIMEOUT", "Provider request timed out")
        }
        throw new ProviderError("PROVIDER_UNAVAILABLE", "Provider response could not be read")
      }

      let json: unknown
      try {
        json = JSON.parse(text)
      } catch {
        throw badResponse("Provider returned invalid JSON")
      }
      const parsedOutput = operation.output.safeParse(json)
      if (!parsedOutput.success) {
        throw badResponse(
          `Provider returned an invalid ${contract.id}.${operationName} response`,
          parsedOutput.error,
        )
      }
      return parsedOutput.data
    }
  }
  return impl as RemoteProviderImpl<C>
}
