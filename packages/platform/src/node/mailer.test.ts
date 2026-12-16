import type { Transporter } from "nodemailer"
import { describe, expect, it } from "vitest"
import { createSmtpMailer } from "./mailer.ts"

function fakeTransportFactory() {
  const configs: Record<string, unknown>[] = []
  const sent: Record<string, unknown>[] = []
  const transport = ((config: Record<string, unknown>) => {
    configs.push(config)
    return {
      sendMail: async (message: Record<string, unknown>) => {
        sent.push(message)
        return { messageId: "msg-1" }
      },
    } as unknown as Transporter
  }) as unknown as (
    config: Parameters<typeof import("nodemailer").createTransport>[0],
  ) => Transporter
  return { configs, sent, transport }
}

describe("smtp mailer", () => {
  it("defaults secure to true on port 465 and false otherwise", async () => {
    const f465 = fakeTransportFactory()
    const mailer465 = createSmtpMailer({
      host: "smtp.mx.cloudflare.net",
      port: 465,
      transport: f465.transport,
    })
    await mailer465.send({ to: "a@example.com", subject: "Hi" })
    expect(f465.configs[0]?.secure).toBe(true)

    const f587 = fakeTransportFactory()
    const mailer587 = createSmtpMailer({
      host: "smtp.mx.cloudflare.net",
      port: 587,
      transport: f587.transport,
    })
    await mailer587.send({ to: "a@example.com", subject: "Hi" })
    expect(f587.configs[0]?.secure).toBe(false)
  })

  it("passes cc and bcc to the transport", async () => {
    const fake = fakeTransportFactory()
    const mailer = createSmtpMailer({
      host: "smtp.mx.cloudflare.net",
      port: 465,
      from: "noreply@example.com",
      transport: fake.transport,
    })
    const result = await mailer.send({
      to: "a@example.com",
      cc: [{ email: "b@example.com", name: "Bob" }],
      bcc: ["c@example.com"],
      subject: "Hi",
    })
    expect(result).toEqual({ id: "msg-1" })
    expect(fake.sent[0]?.cc).toEqual(['"Bob" <b@example.com>'])
    expect(fake.sent[0]?.bcc).toEqual(["c@example.com"])
  })
})
