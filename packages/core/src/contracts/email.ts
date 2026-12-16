import { z } from "zod"
import { defineContract } from "./types.ts"

const mailAddressSchema = z.union([
  z.string().min(1),
  z.object({ email: z.string().min(1), name: z.string().optional() }),
])

/** Same shape as the platform `MailMessage` (packages/platform/src/types/mailer.ts), plus cc/bcc. */
const recipientSchema = z.union([mailAddressSchema, z.array(mailAddressSchema).min(1)])

export const mailMessageSchema = z.object({
  from: mailAddressSchema.optional(),
  to: recipientSchema,
  cc: recipientSchema.optional(),
  bcc: recipientSchema.optional(),
  subject: z.string().min(1),
  text: z.string().optional(),
  html: z.string().optional(),
  replyTo: mailAddressSchema.optional(),
})

export const emailSendOutputSchema = z.object({ id: z.string() })

/** `email@1`: one active transport, failure stops the caller (`closed`). */
export const emailContract = defineContract({
  id: "email",
  version: 1,
  mode: "exclusive",
  failMode: "closed",
  operations: {
    send: { input: mailMessageSchema, output: emailSendOutputSchema },
  },
})

export type EmailMessage = z.input<typeof mailMessageSchema>
export type EmailSendOutput = z.output<typeof emailSendOutputSchema>
