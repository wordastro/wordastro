import { describe, expect, it } from "vitest"
import { emailContract, mailMessageSchema } from "./email.ts"
import { defineContract } from "./types.ts"

const message = { to: "a@example.com", subject: "Hello", text: "Body" }

describe("email@1 contract", () => {
  it("declares exclusive, closed, version 1", () => {
    expect(emailContract.id).toBe("email")
    expect(emailContract.version).toBe(1)
    expect(emailContract.mode).toBe("exclusive")
    expect(emailContract.failMode).toBe("closed")
    expect(Object.keys(emailContract.operations)).toEqual(["send"])
  })

  it("validates the MailMessage shape", () => {
    expect(mailMessageSchema.safeParse(message).success).toBe(true)
    expect(
      mailMessageSchema.safeParse({
        from: { email: "from@example.com", name: "From" },
        to: ["a@example.com", { email: "b@example.com" }],
        subject: "Hi",
        html: "<p>Hi</p>",
        replyTo: "reply@example.com",
      }).success,
    ).toBe(true)
    expect(mailMessageSchema.safeParse({ to: "a@example.com" }).success).toBe(false)
    expect(mailMessageSchema.safeParse({ ...message, to: [] }).success).toBe(false)
  })

  it("defineContract keeps mode and failMode", () => {
    const custom = defineContract({
      id: "demo",
      version: 1,
      mode: "fanout",
      failMode: "open",
      operations: { send: { input: mailMessageSchema, output: mailMessageSchema } },
    })
    expect(custom.mode).toBe("fanout")
    expect(custom.failMode).toBe("open")
  })
})
