// Built-in `core-log-mailer`: records each message in audit_log instead of sending it.
import { auditLog, nowIso, ulid } from "@wa/db"
import type { Platform } from "@wa/platform"
import type { EmailMessage } from "../contracts/email.ts"
import { ProviderError } from "../contracts/types.ts"
import type { ProviderImpl } from "./registry.ts"

export const CORE_LOG_MAILER_ID = "core-log-mailer"
const TEXT_LIMIT = 500

function addresses(value: unknown): string[] {
  const items = Array.isArray(value) ? value : value == null ? [] : [value]
  const emails: string[] = []
  for (const item of items) {
    if (typeof item === "string" && item.length > 0) {
      emails.push(item)
      continue
    }
    if (item && typeof item === "object") {
      const email = (item as { email?: unknown }).email
      if (typeof email === "string" && email.length > 0) emails.push(email)
    }
  }
  return emails
}

export function createLogMailer(platform: Platform): ProviderImpl {
  return {
    async send(input: unknown) {
      const client = platform.db?.client
      if (!client) {
        throw new ProviderError("PROVIDER_UNAVAILABLE", "Database is unavailable")
      }
      const message = input as EmailMessage
      const to = addresses(message.to)
      const cc = addresses(message.cc)
      const bcc = addresses(message.bcc)
      const id = ulid()
      const now = nowIso()
      await client.insert(auditLog).values({
        id,
        action: "mail.logged",
        objectKind: "mail",
        objectId: to[0] ?? null,
        meta: {
          to,
          cc,
          bcc,
          subject: message.subject,
          text: typeof message.text === "string" ? message.text.slice(0, TEXT_LIMIT) : null,
        },
        at: now,
        createdAt: now,
        updatedAt: now,
      })
      return { id }
    },
  }
}
