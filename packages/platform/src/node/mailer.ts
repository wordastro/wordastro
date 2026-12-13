import type { Transporter } from "nodemailer"
import { createTransport } from "nodemailer"
import { PlatformFeatureError } from "../shared/errors.ts"
import type { MailAddress, Mailer, MailMessage, MailSendResult } from "../types/mailer.ts"

export interface SmtpMailerOptions {
  host?: string
  port?: number
  secure?: boolean
  user?: string
  pass?: string
  from?: string
}

function address(value: MailAddress): string {
  return typeof value === "string"
    ? value
    : value.name
      ? `"${value.name}" <${value.email}>`
      : value.email
}

/** SMTP transport; configured from `EMAIL_SMTP_*` environment variables. */
export function createSmtpMailer(options: SmtpMailerOptions): Mailer {
  const enabled = Boolean(options.host)
  let transporter: Transporter | null = null

  const getTransporter = (): Transporter => {
    if (!enabled) throw new PlatformFeatureError("mail", "SMTP is not configured")
    transporter ??= createTransport({
      host: options.host,
      port: options.port ?? 587,
      secure: options.secure ?? false,
      auth: options.user ? { user: options.user, pass: options.pass } : undefined,
    })
    return transporter
  }

  return {
    async send(message: MailMessage): Promise<MailSendResult> {
      const transport = getTransporter()
      const recipients = Array.isArray(message.to) ? message.to : [message.to]
      const info = await transport.sendMail({
        from: message.from ? address(message.from) : options.from,
        to: recipients.map(address),
        subject: message.subject,
        text: message.text,
        html: message.html,
        replyTo: message.replyTo ? address(message.replyTo) : undefined,
      })
      return { id: info.messageId }
    },
  }
}
