import { describe, expect, it } from "vitest"
import { signUploadToken, verifyUploadToken } from "./upload-token.ts"

const secret = "test-secret"

describe("upload token", () => {
  it("decodes a signed token", async () => {
    const token = await signUploadToken(
      { key: "media/a.png", contentType: "image/png", expiresAt: Date.now() + 60_000 },
      secret,
    )
    const payload = await verifyUploadToken(token, secret)
    expect(payload?.key).toBe("media/a.png")
    expect(payload?.contentType).toBe("image/png")
  })

  it("rejects a tampered signature", async () => {
    const token = await signUploadToken({ key: "a", expiresAt: Date.now() + 60_000 }, secret)
    const [body, signature] = token.split(".")
    const tampered = `${body}.${signature?.slice(0, -2)}xx`
    expect(await verifyUploadToken(tampered, secret)).toBeNull()
  })

  it("does not verify with the wrong secret", async () => {
    const token = await signUploadToken({ key: "a", expiresAt: Date.now() + 60_000 }, secret)
    expect(await verifyUploadToken(token, "another")).toBeNull()
  })

  it("rejects an expired token", async () => {
    const token = await signUploadToken({ key: "a", expiresAt: Date.now() - 1 }, secret)
    expect(await verifyUploadToken(token, secret)).toBeNull()
  })
})
