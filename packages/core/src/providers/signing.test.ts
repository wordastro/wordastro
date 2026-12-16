import { describe, expect, it } from "vitest"
import { ProviderError } from "../contracts/types.ts"
import { signBody, verifySignature } from "./signing.ts"

const secret = "test-provider-secret"
const timestamp = 1_700_000_000
const body = JSON.stringify({ to: "a@example.com", subject: "Hi" })

function headerFor(signature: string, time = timestamp): string {
  return `t=${time},v1=${signature}`
}

describe("signing", () => {
  it("signs and verifies timestamp.body with HMAC-SHA256 hex", async () => {
    const signature = await signBody(secret, timestamp, body)
    expect(signature).toMatch(/^[0-9a-f]{64}$/)
    await expect(verifySignature(secret, headerFor(signature), body, timestamp + 10)).resolves.toBe(
      true,
    )
  })

  it("rejects a tampered body or signature", async () => {
    const signature = await signBody(secret, timestamp, body)
    await expect(
      verifySignature(secret, headerFor(signature), `${body} `, timestamp),
    ).rejects.toMatchObject({ code: "PROVIDER_SIGNATURE_INVALID" })
    const tampered = signature.slice(0, -1) + (signature.endsWith("0") ? "1" : "0")
    await expect(
      verifySignature(secret, headerFor(tampered), body, timestamp),
    ).rejects.toMatchObject({ code: "PROVIDER_SIGNATURE_INVALID" })
  })

  it("rejects clock skew over 300 seconds", async () => {
    const signature = await signBody(secret, timestamp, body)
    await expect(
      verifySignature(secret, headerFor(signature), body, timestamp + 301),
    ).rejects.toBeInstanceOf(ProviderError)
    await expect(
      verifySignature(secret, headerFor(signature), body, timestamp + 300),
    ).resolves.toBe(true)
  })

  it("rejects malformed headers", async () => {
    const signature = await signBody(secret, timestamp, body)
    for (const header of [
      "",
      `t=${timestamp}`,
      `v1=${signature}`,
      `t=abc,v1=${signature}`,
      `t=${timestamp},v1=zz`,
      `t=${timestamp},v1=${signature},x=1`,
    ]) {
      await expect(verifySignature(secret, header, body, timestamp)).rejects.toMatchObject({
        code: "PROVIDER_SIGNATURE_INVALID",
      })
    }
  })
})
