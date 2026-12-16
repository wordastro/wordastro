// Short-lived, scoped callback tokens for remote providers (docs/10 provider.md §3.2).
import { ProviderError } from "../contracts/types.ts"
import { constantTimeEqual, hmacSha256 } from "./signing.ts"

const encoder = new TextEncoder()
const decoder = new TextDecoder()

export interface CallbackTokenPayload {
  exp: number
  pid: string
  permissions: string[]
}

export interface IssueCallbackTokenInput {
  providerId: string
  permissions: readonly string[]
  ttl?: number
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = ""
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

function base64UrlDecode(value: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null
  try {
    const padded = value.replace(/-/g, "+").replace(/_/g, "/")
    const binary = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4))
    const bytes = new Uint8Array(binary.length)
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index)
    }
    return bytes
  } catch {
    return null
  }
}

function invalidToken(): ProviderError {
  return new ProviderError("PROVIDER_SIGNATURE_INVALID", "Invalid callback token")
}

function signingKey(key: string): string {
  return `wa-provider-callback:${key}`
}

/** Issues `base64url(payload).sig` with expiry, provider id and permissions. */
export async function issueCallbackToken(
  key: string,
  input: IssueCallbackTokenInput,
): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  const payload: CallbackTokenPayload = {
    exp: now + (input.ttl ?? 300),
    pid: input.providerId,
    permissions: [...input.permissions],
  }
  const body = base64UrlEncode(encoder.encode(JSON.stringify(payload)))
  const signature = await hmacSha256(signingKey(key), body)
  return `${body}.${base64UrlEncode(signature)}`
}

/** Returns the payload for a valid, unexpired token; throws PROVIDER_SIGNATURE_INVALID otherwise. */
export async function verifyCallbackToken(
  key: string,
  token: string,
  now: number = Math.floor(Date.now() / 1000),
): Promise<CallbackTokenPayload> {
  if (typeof token !== "string") throw invalidToken()
  const separator = token.indexOf(".")
  if (separator <= 0 || separator !== token.lastIndexOf(".")) throw invalidToken()
  const body = token.slice(0, separator)
  const signature = token.slice(separator + 1)
  const provided = base64UrlDecode(signature)
  if (!provided || base64UrlEncode(provided) !== signature) throw invalidToken()
  const expected = await hmacSha256(signingKey(key), body)
  if (!constantTimeEqual(expected, provided)) throw invalidToken()

  const payloadBytes = base64UrlDecode(body)
  if (!payloadBytes) throw invalidToken()
  let parsed: unknown
  try {
    parsed = JSON.parse(decoder.decode(payloadBytes))
  } catch {
    throw invalidToken()
  }
  if (!parsed || typeof parsed !== "object") throw invalidToken()
  const record = parsed as Record<string, unknown>
  if (typeof record.exp !== "number" || !Number.isFinite(record.exp)) throw invalidToken()
  if (typeof record.pid !== "string" || record.pid.length === 0) throw invalidToken()
  if (
    !Array.isArray(record.permissions) ||
    !record.permissions.every((permission) => typeof permission === "string")
  ) {
    throw invalidToken()
  }
  if (record.exp <= now) throw invalidToken()
  return {
    exp: record.exp,
    pid: record.pid,
    permissions: record.permissions as string[],
  }
}
