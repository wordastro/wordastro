import { PlatformFeatureError } from "../shared/errors.ts"
import type { MailAddress, Mailer, MailMessage, MailSendResult } from "../types/mailer.ts"

function toEmailAddress(value: MailAddress): EmailAddress {
  return typeof value === "string"
    ? { email: value, name: "" }
    : { email: value.email, name: value.name ?? "" }
}

function toEmailAddresses(value: MailAddress | MailAddress[]): EmailAddress[] {
  const list = Array.isArray(value) ? value : [value]
  return list.map(toEmailAddress)
}

function errorCode(error: unknown): string | undefined {
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code?: unknown }).code
    if (typeof code === "string" && code.length > 0) return code
  }
  return undefined
}

export interface CloudflareMailerOptions {
  binding?: SendEmail
  from?: string
}

/** Sends through the `send_email` binding. */
export function createCloudflareMailer(options: CloudflareMailerOptions): Mailer {
  return {
    async send(message: MailMessage): Promise<MailSendResult> {
      if (!options.binding) {
        throw new PlatformFeatureError("mail", "send_email binding is not configured")
      }
      const from = message.from
        ? toEmailAddress(message.from)
        : options.from
          ? toEmailAddress(options.from)
          : undefined
      if (!from) {
        throw new PlatformFeatureError("mail", "EMAIL_FROM is not set")
      }
      try {
        const result = await options.binding.send({
          from,
          to: toEmailAddresses(message.to),
          cc: message.cc ? toEmailAddresses(message.cc) : undefined,
          bcc: message.bcc ? toEmailAddresses(message.bcc) : undefined,
          subject: message.subject,
          text: message.text,
          html: message.html,
          replyTo: message.replyTo ? toEmailAddress(message.replyTo) : undefined,
        })
        return { id: result.messageId }
      } catch (error) {
        const code = errorCode(error)
        const detail = code ?? (error instanceof Error ? error.message : String(error))
        throw new Error(`send_email failed: ${detail}`, { cause: error })
      }
    },
  }
}
