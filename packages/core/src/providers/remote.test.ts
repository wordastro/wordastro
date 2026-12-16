import { describe, expect, it } from "vitest"
import { emailContract } from "../contracts/email.ts"
import { verifyCallbackToken } from "./callback-token.ts"
import { remoteImpl } from "./remote.ts"
import { verifySignature } from "./signing.ts"

const endpoint = "https://provider.example.com"
const secret = "remote-secret"
const input = { to: "a@example.com", subject: "Hi", text: "Body" }

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  })
}

describe("remote provider implementation", () => {
  it("posts signed JSON and returns the validated output", async () => {
    const seen: { url: string; init: RequestInit }[] = []
    const fakeFetch: typeof fetch = async (request, init) => {
      seen.push({ url: String(request), init: init ?? {} })
      return jsonResponse({ id: "remote-1" })
    }
    const impl = remoteImpl(emailContract, { endpoint, secret, fetch: fakeFetch })
    const result = await impl.send(input, { idempotencyKey: "key-1" })
    expect(result).toEqual({ id: "remote-1" })
    expect(seen).toHaveLength(1)
    const [call] = seen
    expect(call?.url).toBe(`${endpoint}/send`)
    expect(call?.init.method).toBe("POST")
    expect(call?.init.redirect).toBe("manual")
    const headers = new Headers(call?.init.headers)
    expect(headers.get("content-type")).toBe("application/json")
    expect(headers.get("X-WA-Idempotency-Key")).toBe("key-1")
    const body = String(call?.init.body)
    const signature = headers.get("X-WA-Signature")
    expect(signature).toBeTruthy()
    await expect(
      verifySignature(secret, signature ?? "", body, Math.floor(Date.now() / 1000)),
    ).resolves.toBe(true)
  })

  it("generates an idempotency key when the caller omits one", async () => {
    let seenKey: string | null = null
    const fakeFetch: typeof fetch = async (_request, init) => {
      seenKey = new Headers(init?.headers).get("X-WA-Idempotency-Key")
      return jsonResponse({ id: "remote-1" })
    }
    const impl = remoteImpl(emailContract, { endpoint, secret, fetch: fakeFetch })
    await impl.send(input)
    expect(seenKey).toMatch(/^[0-9a-f-]{36}$/)
  })

  it("sends a scoped callback token header when configured", async () => {
    let token: string | null = null
    let body = ""
    const fakeFetch: typeof fetch = async (_request, init) => {
      const headers = new Headers(init?.headers)
      token = headers.get("X-WA-Callback-Token")
      body = String(init?.body ?? "")
      const signature = headers.get("X-WA-Signature") ?? ""
      await expect(
        verifySignature(secret, signature, body, Math.floor(Date.now() / 1000)),
      ).resolves.toBe(true)
      return jsonResponse({ id: "remote-1" })
    }
    const impl = remoteImpl(emailContract, {
      endpoint,
      secret,
      fetch: fakeFetch,
      callbackKey: "active-key",
      providerId: "acme-mail",
    })
    await impl.send(input)
    expect(token).toBeTruthy()
    const payload = await verifyCallbackToken("active-key", token ?? "")
    expect(payload.pid).toBe("acme-mail")
    expect(payload.permissions).toEqual(["log"])
    expect(body).not.toContain(token ?? "")
  })

  it("sends X-WA-Conformance only in conformance calls and withholds the callback token", async () => {
    const seen: { conformance: string | null; token: string | null }[] = []
    const fakeFetch: typeof fetch = async (_request, init) => {
      const headers = new Headers(init?.headers)
      seen.push({
        conformance: headers.get("X-WA-Conformance"),
        token: headers.get("X-WA-Callback-Token"),
      })
      return jsonResponse({ id: "remote-1" })
    }
    const impl = remoteImpl(emailContract, {
      endpoint,
      secret,
      fetch: fakeFetch,
      callbackKey: "active-key",
      providerId: "acme-mail",
    })
    await impl.send(input)
    await impl.send(input, { conformance: true })
    expect(seen[0]?.conformance).toBeNull()
    expect(seen[0]?.token).toBeTruthy()
    expect(seen[1]?.conformance).toBe("1")
    expect(seen[1]?.token).toBeNull()
  })

  it("omits the callback token header when the key is absent", async () => {
    let token: string | null = "unset"
    const fakeFetch: typeof fetch = async (_request, init) => {
      token = new Headers(init?.headers).get("X-WA-Callback-Token")
      return jsonResponse({ id: "remote-1" })
    }
    await remoteImpl(emailContract, { endpoint, secret, fetch: fakeFetch }).send(input)
    expect(token).toBeNull()
  })

  it("maps timeout to PROVIDER_TIMEOUT", async () => {
    const fakeFetch: typeof fetch = async () => {
      throw Object.assign(new Error("timed out"), { name: "TimeoutError" })
    }
    const impl = remoteImpl(emailContract, { endpoint, secret, fetch: fakeFetch })
    await expect(impl.send(input)).rejects.toMatchObject({ code: "PROVIDER_TIMEOUT" })
  })

  it("maps network errors and 5xx to PROVIDER_UNAVAILABLE", async () => {
    const failing: typeof fetch = async () => {
      throw new Error("network down")
    }
    const impl = remoteImpl(emailContract, { endpoint, secret, fetch: failing })
    await expect(impl.send(input)).rejects.toMatchObject({ code: "PROVIDER_UNAVAILABLE" })

    const serverError: typeof fetch = async () => new Response("oops", { status: 502 })
    const badServer = remoteImpl(emailContract, { endpoint, secret, fetch: serverError })
    await expect(badServer.send(input)).rejects.toMatchObject({ code: "PROVIDER_UNAVAILABLE" })
  })

  it("maps invalid JSON, schema mismatches and redirects to PROVIDER_BAD_RESPONSE", async () => {
    const invalidJson: typeof fetch = async () => new Response("not-json", { status: 200 })
    await expect(
      remoteImpl(emailContract, { endpoint, secret, fetch: invalidJson }).send(input),
    ).rejects.toMatchObject({ code: "PROVIDER_BAD_RESPONSE" })

    const mismatch: typeof fetch = async () => jsonResponse({ wrong: true })
    await expect(
      remoteImpl(emailContract, { endpoint, secret, fetch: mismatch }).send(input),
    ).rejects.toMatchObject({ code: "PROVIDER_BAD_RESPONSE" })

    const redirect: typeof fetch = async () =>
      new Response(null, { status: 302, headers: { location: "https://elsewhere.example.com" } })
    await expect(
      remoteImpl(emailContract, { endpoint, secret, fetch: redirect }).send(input),
    ).rejects.toMatchObject({ code: "PROVIDER_BAD_RESPONSE" })
  })

  it("rejects responses over 256 KB", async () => {
    const huge: typeof fetch = async () => new Response("x".repeat(256 * 1024 + 1), { status: 200 })
    await expect(
      remoteImpl(emailContract, { endpoint, secret, fetch: huge }).send(input),
    ).rejects.toMatchObject({ code: "PROVIDER_BAD_RESPONSE" })
  })

  it("validates input against the contract before calling fetch", async () => {
    let called = false
    const fakeFetch: typeof fetch = async () => {
      called = true
      return jsonResponse({ id: "remote-1" })
    }
    const impl = remoteImpl(emailContract, { endpoint, secret, fetch: fakeFetch })
    await expect(impl.send({ to: "a@example.com" })).rejects.toThrow()
    expect(called).toBe(false)
  })

  it("enforces https public endpoints except opted-in local tests", () => {
    expect(() => remoteImpl(emailContract, { endpoint: "http://example.com", secret })).toThrow()
    expect(() => remoteImpl(emailContract, { endpoint: "https://127.0.0.1", secret })).toThrow()
    expect(() => remoteImpl(emailContract, { endpoint: "http://localhost:8787", secret })).toThrow()
    expect(
      remoteImpl(emailContract, {
        endpoint: "http://localhost:8787",
        secret,
        allowInsecureLocal: true,
      }),
    ).toBeTruthy()
  })
})
