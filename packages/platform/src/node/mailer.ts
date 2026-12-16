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
  /** Overrides the transport factory; defaults to nodemailer's `createTransport`. */
  transport?: (config: Parameters<typeof createTransport>[0]) => Transporter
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
  const port = options.port ?? 587
  const secure = options.secure ?? port === 465
  let transporter: Transporter | null = null

  const getTransporter = (): Transporter => {
    if (!enabled) throw new PlatformFeatureError("mail", "SMTP is not configured")
    transporter ??= (options.transport ?? createTransport)({
      host: options.host,
      port,
      secure,
      auth: options.user ? { user: options.user, pass: options.pass } : undefined,
    })
    return transporter
  }

  return {
    async send(message: MailMessage): Promise<MailSendResult> {
      const transport = getTransporter()
      const recipients = Array.isArray(message.to) ? message.to : [message.to]
      const cc = message.cc
        ? (Array.isArray(message.cc) ? message.cc : [message.cc]).map(address)
        : undefined
      const bcc = message.bcc
        ? (Array.isArray(message.bcc) ? message.bcc : [message.bcc]).map(address)
        : undefined
      const info = await transport.sendMail({
        from: message.from ? address(message.from) : options.from,
        to: recipients.map(address),
        cc,
        bcc,
        subject: message.subject,
        text: message.text,
        html: message.html,
        replyTo: message.replyTo ? address(message.replyTo) : undefined,
      })
      return { id: info.messageId }
    },
  }
}
