import { describe, expect, it } from "vitest"
import { issueCallbackToken, verifyCallbackToken } from "./callback-token.ts"
import { hmacSha256 } from "./signing.ts"

const key = "active-encryption-key"

describe("callback token", () => {
  it("issues a compact token and verifies its payload", async () => {
    const token = await issueCallbackToken(key, {
      providerId: "acme-rental",
      permissions: ["log"],
    })
    expect(token.split(".")).toHaveLength(2)
    const payload = await verifyCallbackToken(key, token)
    expect(payload.pid).toBe("acme-rental")
    expect(payload.permissions).toEqual(["log"])
    expect(payload.exp).toBeGreaterThan(Math.floor(Date.now() / 1000))
  })

  it("rejects expired tokens", async () => {
    const token = await issueCallbackToken(key, {
      providerId: "acme-rental",
      permissions: ["log"],
      ttl: -10,
    })
    await expect(verifyCallbackToken(key, token)).rejects.toMatchObject({
      code: "PROVIDER_SIGNATURE_INVALID",
    })
  })

  it("rejects a token signed with the plain key", async () => {
    const payload = {
      exp: Math.floor(Date.now() / 1000) + 60,
      pid: "acme-rental",
      permissions: ["log"],
    }
    const body = btoa(JSON.stringify(payload))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "")
    const signature = await hmacSha256(key, body)
    let binary = ""
    for (const byte of signature) binary += String.fromCharCode(byte)
    const sig = btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
    await expect(verifyCallbackToken(key, `${body}.${sig}`)).rejects.toMatchObject({
      code: "PROVIDER_SIGNATURE_INVALID",
    })
  })

  it("rejects a tampered payload or signature", async () => {
    const token = await issueCallbackToken(key, {
      providerId: "acme-rental",
      permissions: ["log"],
    })
    const [body, signature] = token.split(".")
    await expect(verifyCallbackToken(key, `${body}x.${signature}`)).rejects.toMatchObject({
      code: "PROVIDER_SIGNATURE_INVALID",
    })
    await expect(
      verifyCallbackToken(key, `${body}.${signature?.slice(0, -1)}x`),
    ).rejects.toMatchObject({ code: "PROVIDER_SIGNATURE_INVALID" })
    await expect(verifyCallbackToken("another-key", token)).rejects.toMatchObject({
      code: "PROVIDER_SIGNATURE_INVALID",
    })
  })
})
