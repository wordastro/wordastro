import { describe, expect, it } from "vitest"
import { PlatformFeatureError } from "../shared/errors.ts"
import { createCloudflareMailer } from "./mailer.ts"

interface Captured {
  from?: EmailAddress
  to?: EmailAddress | EmailAddress[]
  cc?: EmailAddress | EmailAddress[]
  bcc?: EmailAddress | EmailAddress[]
  subject?: string
}

function fakeBinding(captured: Captured, thrown?: unknown): SendEmail {
  return {
    send: async (message: unknown) => {
      Object.assign(captured, message as Record<string, unknown>)
      if (thrown) throw thrown
      return { messageId: "msg-1" }
    },
  } as unknown as SendEmail
}

describe("cloudflare mailer", () => {
  it("uses the default from, maps cc/bcc and returns the message id", async () => {
    const captured: Captured = {}
    const mailer = createCloudflareMailer({
      binding: fakeBinding(captured),
      from: "noreply@example.com",
    })
    const result = await mailer.send({
      to: { email: "a@example.com", name: "Alice" },
      cc: ["b@example.com", { email: "c@example.com", name: "Cara" }],
      bcc: "d@example.com",
      subject: "Hi",
    })
    expect(result).toEqual({ id: "msg-1" })
    expect(captured.from).toEqual({ email: "noreply@example.com", name: "" })
    expect(captured.to).toEqual([{ email: "a@example.com", name: "Alice" }])
    expect(captured.cc).toEqual([
      { email: "b@example.com", name: "" },
      { email: "c@example.com", name: "Cara" },
    ])
    expect(captured.bcc).toEqual([{ email: "d@example.com", name: "" }])
  })

  it("throws when no from is configured", async () => {
    const mailer = createCloudflareMailer({ binding: fakeBinding({}) })
    await expect(mailer.send({ to: "a@example.com", subject: "Hi" })).rejects.toBeInstanceOf(
      PlatformFeatureError,
    )
    await expect(mailer.send({ to: "a@example.com", subject: "Hi" })).rejects.toThrow(
      /EMAIL_FROM is not set/,
    )
  })

  it("includes the binding error code in the thrown message", async () => {
    const error = Object.assign(new Error("recipient restricted"), {
      code: "E_RECIPIENT_PLAN_RESTRICTED",
    })
    const mailer = createCloudflareMailer({
      binding: fakeBinding({}, error),
      from: "noreply@example.com",
    })
    await expect(mailer.send({ to: "a@example.com", subject: "Hi" })).rejects.toThrow(
      "send_email failed: E_RECIPIENT_PLAN_RESTRICTED",
    )
  })
})
