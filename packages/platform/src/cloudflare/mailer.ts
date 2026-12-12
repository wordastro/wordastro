import { PlatformFeatureError } from "../shared/errors.ts"
import type { MailAddress, Mailer, MailMessage, MailSendResult } from "../types/mailer.ts"

function toEmailAddress(value: MailAddress): EmailAddress {
  return typeof value === "string"
    ? { email: value, name: "" }
    : { email: value.email, name: value.name ?? "" }
}

export interface CloudflareMailerOptions {
  binding?: SendEmail
  from?: string
}

/** `send_email` binding'i üzerinden gönderim. */
export function createCloudflareMailer(options: CloudflareMailerOptions): Mailer {
  return {
    async send(message: MailMessage): Promise<MailSendResult> {
      if (!options.binding) {
        throw new PlatformFeatureError("mail", "send_email binding yok")
      }
      const recipients = Array.isArray(message.to) ? message.to : [message.to]
      const result = await options.binding.send({
        from: message.from ? toEmailAddress(message.from) : (options.from ?? "noreply@localhost"),
        to: recipients.map(toEmailAddress),
        subject: message.subject,
        text: message.text,
        html: message.html,
        replyTo: message.replyTo ? toEmailAddress(message.replyTo) : undefined,
      })
      return { id: result.messageId }
    },
  }
}
