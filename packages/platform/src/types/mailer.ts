export type MailAddress = string | { email: string; name?: string }

export interface MailMessage {
  from?: MailAddress
  to: MailAddress | MailAddress[]
  cc?: MailAddress | MailAddress[]
  bcc?: MailAddress | MailAddress[]
  subject: string
  text?: string
  html?: string
  replyTo?: MailAddress
}

export interface MailSendResult {
  id: string
}

export interface Mailer {
  send(message: MailMessage): Promise<MailSendResult>
}
