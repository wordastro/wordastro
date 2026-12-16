import { describe, expect, it, vi } from "vitest"
import worker from "../../../../examples/remote-email-provider/worker.ts"
import { signBody } from "./signing.ts"

const secret = "example-provider-secret"
const env = { WA_PROVIDER_SECRET: secret }
const endpoint = "https://provider.example.com/send"
const payload = { to: "a@example.com", subject: "Hello", text: "Body" }

async function signedRequest(body: string, timestamp: number): Promise<Request> {
  const signature = await signBody(secret, timestamp, body)
  return new Request(endpoint, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "X-WA-Signature": `t=${timestamp},v1=${signature}`,
    },
    body,
  })
}

describe("remote email example worker", () => {
  it("accepts a validly signed email send and returns {id}", async () => {
    const request = await signedRequest(JSON.stringify(payload), Math.floor(Date.now() / 1000))
    const response = await worker.fetch(request, env)
    expect(response.status).toBe(200)
    const result = (await response.json()) as { id: string }
    expect(result.id).toMatch(/^remote-/)
  })

  it("rejects tampered signatures and stale timestamps", async () => {
    const body = JSON.stringify(payload)
    const now = Math.floor(Date.now() / 1000)
    const valid = await signedRequest(body, now)
    valid.headers.set("X-WA-Signature", `${valid.headers.get("X-WA-Signature")}0`)
    expect((await worker.fetch(valid, env)).status).toBe(401)

    const stale = await signedRequest(body, now - 301)
    expect((await worker.fetch(stale, env)).status).toBe(401)
  })

  it("returns a conformance id without calling back on X-WA-Conformance", async () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal("fetch", fetchSpy)
    try {
      const request = await signedRequest(JSON.stringify(payload), Math.floor(Date.now() / 1000))
      request.headers.set("X-WA-Conformance", "1")
      request.headers.set("X-WA-Callback-Token", "callback-token")
      const response = await worker.fetch(request, {
        ...env,
        WA_CALLBACK_URL: "https://core.example.com/wa-api/providers/callback",
      })
      expect(response.status).toBe(200)
      const result = (await response.json()) as { id: string }
      expect(result.id).toMatch(/^conformance-/)
      expect(fetchSpy).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it("rejects invalid input shape", async () => {
    const body = JSON.stringify({ to: "a@example.com", subject: "" })
    const request = await signedRequest(body, Math.floor(Date.now() / 1000))
    expect((await worker.fetch(request, env)).status).toBe(400)
  })
})
