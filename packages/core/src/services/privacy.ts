// Export / Erase Personal Data requests (docs/04 §7, docs/06 §10.7):
// Pending → Confirmed (email link) → Completed / Failed.
import { nowIso, type PrivacyRequest, privacyRequests, ulid, user, userMeta } from "@wa/db"
import type { Platform } from "@wa/platform"
import { and, eq, inArray, or, sql } from "drizzle-orm"
import { z } from "zod"
import { safeEqual, sha256Hex } from "../auth/tokens.ts"
import { msg } from "../msg.ts"
import { notFound, parseInput, requireCan, type ServiceContext, ServiceError } from "./context.ts"
import { META_KEYS } from "./users.ts"

export const PRIVACY_CAPABILITY = "tools:privacy"
export const PRIVACY_KINDS = ["export", "erase"] as const
export const PRIVACY_STATUSES = ["pending", "confirmed", "completed", "failed"] as const
export type PrivacyKind = (typeof PRIVACY_KINDS)[number]
export type PrivacyStatus = (typeof PRIVACY_STATUSES)[number]

/** How long the confirmation link in the email works. */
const CONFIRM_MS = 24 * 3600 * 1000

export const privacyRequestSchema = z.object({
  kind: z.enum(PRIVACY_KINDS),
  username_or_email: z.string().trim().min(1).max(254),
  send_confirmation_email: z.boolean().default(true),
})
export type PrivacyRequestInput = z.input<typeof privacyRequestSchema>

export interface PrivacyRequestView {
  id: string
  kind: PrivacyKind
  email: string
  status: PrivacyStatus
  createdAt: string
  updatedAt: string
  completedAt: string | null
  hasFile: boolean
}

export function privacyView(row: PrivacyRequest): PrivacyRequestView {
  const { id, email, createdAt, updatedAt, completedAt } = row
  const kind = row.kind as PrivacyKind
  const status = row.status as PrivacyStatus
  return { id, kind, email, status, createdAt, updatedAt, completedAt, hasFile: !!row.fileKey }
}

export async function loadPrivacyRequest(ctx: ServiceContext, id: string): Promise<PrivacyRequest> {
  requireCan(ctx, PRIVACY_CAPABILITY)
  const [row] = await ctx.platform.db.client
    .select()
    .from(privacyRequests)
    .where(eq(privacyRequests.id, id))
  if (!row) throw notFound("Request")
  return row
}

const ACTIONS: Record<PrivacyKind, string> = {
  export: "Export Personal Data",
  erase: "Erase Personal Data",
}

/** Sends the confirmation link; the request stays usable (Re-send) when mail fails. */
async function sendConfirmation(platform: Platform, row: PrivacyRequest, siteUrl: string) {
  const token = `${row.id}.${crypto.randomUUID()}${crypto.randomUUID()}`.replaceAll("-", "")
  const updatedAt = nowIso()
  await platform.db.client
    .update(privacyRequests)
    .set({ status: "pending", tokenHash: await sha256Hex(token), updatedAt })
    .where(eq(privacyRequests.id, row.id))
  const url = `${siteUrl.replace(/\/$/, "")}/wa-api/privacy/confirm?token=${encodeURIComponent(token)}`
  try {
    await platform.mailer.send({
      to: row.email,
      subject: `Confirm the action: ${ACTIONS[row.kind as PrivacyKind]}`,
      text: `A request was made to perform this action on your account: ${ACTIONS[row.kind as PrivacyKind]}.\n\nTo confirm it, open this link within 24 hours:\n\n${url}\n\nYou can ignore this email if you did not ask for it.`,
    })
    return true
  } catch {
    return false
  }
}

/** Finds the requester: an email address as is, otherwise a user's name. */
async function requesterEmail(ctx: ServiceContext, value: string): Promise<string> {
  if (value.includes("@")) {
    if (z.email().safeParse(value).success) return value.toLowerCase()
  } else {
    // The username (`user_login` meta), else the account name for users without one.
    const [row] = await ctx.platform.db.client
      .select({ email: user.email })
      .from(user)
      .leftJoin(userMeta, and(eq(userMeta.userId, user.id), eq(userMeta.key, META_KEYS.username)))
      .where(or(eq(userMeta.value, value.toLowerCase()), eq(user.name, value)))
      .orderBy(sql`${userMeta.value} IS NULL`)
      .limit(1)
    if (row) return row.email.toLowerCase()
  }
  throw new ServiceError(422, "VALIDATION_ERROR", msg("Invalid request"), {
    username_or_email: msg("Unable to find a user with that username or email address."),
  })
}

export async function createPrivacyRequest(
  ctx: ServiceContext,
  input: PrivacyRequestInput,
  siteUrl: string,
): Promise<{ request: PrivacyRequestView; emailSent: boolean }> {
  requireCan(ctx, PRIVACY_CAPABILITY)
  const data = parseInput(privacyRequestSchema, input)
  const email = await requesterEmail(ctx, data.username_or_email)
  const db = ctx.platform.db.client
  const [open] = await db
    .select({ id: privacyRequests.id })
    .from(privacyRequests)
    .where(
      and(
        eq(privacyRequests.email, email),
        eq(privacyRequests.kind, data.kind),
        inArray(privacyRequests.status, ["pending", "confirmed"]),
      ),
    )
  if (open) {
    throw new ServiceError(409, "CONFLICT", msg("A request for this email address already exists."))
  }
  const now = nowIso()
  const row: PrivacyRequest = {
    id: ulid(),
    email,
    kind: data.kind,
    status: data.send_confirmation_email ? "pending" : "confirmed",
    tokenHash: null,
    completedAt: null,
    fileKey: null,
    createdAt: now,
    updatedAt: now,
  }
  await db.insert(privacyRequests).values(row)
  const emailSent = data.send_confirmation_email
    ? await sendConfirmation(ctx.platform, row, siteUrl)
    : false
  return { request: privacyView(await loadPrivacyRequest(ctx, row.id)), emailSent }
}

/** Re-sends the confirmation email with a fresh link; pending requests only. */
export async function resendPrivacyRequest(
  ctx: ServiceContext,
  id: string,
  siteUrl: string,
): Promise<{ request: PrivacyRequestView; emailSent: boolean }> {
  const row = await loadPrivacyRequest(ctx, id)
  if (row.status !== "pending") {
    throw new ServiceError(409, "CONFLICT", msg("Only pending requests can be re-sent."))
  }
  const emailSent = await sendConfirmation(ctx.platform, row, siteUrl)
  return { request: privacyView(await loadPrivacyRequest(ctx, id)), emailSent }
}

/** Public: the requester's email link. Bad, expired and used tokens all get the same answer. */
/** `<ulid>.<64 hex>`, as `sendConfirmation` builds it; anything else never reaches the database. */
export const PRIVACY_TOKEN = /^[0-9A-Z]{26}\.[0-9a-f]{64}$/

/** One answer for every bad, used or expired link, so none can be told apart. */
export const invalidPrivacyToken = () =>
  new ServiceError(400, "INVALID_TOKEN", msg("This confirmation link is invalid or has expired."))

export async function confirmPrivacyRequest(
  platform: Platform,
  token: string,
  now = Date.now(),
): Promise<{ id: string; kind: PrivacyKind }> {
  const invalid = invalidPrivacyToken()
  if (!PRIVACY_TOKEN.test(token)) throw invalid
  const id = token.slice(0, 26)
  const db = platform.db.client
  const [row] = await db.select().from(privacyRequests).where(eq(privacyRequests.id, id))
  const hash = await sha256Hex(token)
  if (!row?.tokenHash || row.status !== "pending" || !safeEqual(row.tokenHash, hash)) throw invalid
  if (now - Date.parse(row.updatedAt) > CONFIRM_MS) throw invalid
  await db
    .update(privacyRequests)
    .set({ status: "confirmed", tokenHash: null, updatedAt: nowIso() })
    .where(and(eq(privacyRequests.id, id), eq(privacyRequests.tokenHash, hash)))
  return { id, kind: row.kind as PrivacyKind }
}

export async function completePrivacyRequest(
  ctx: ServiceContext,
  id: string,
): Promise<PrivacyRequestView> {
  await loadPrivacyRequest(ctx, id)
  const now = nowIso()
  await ctx.platform.db.client
    .update(privacyRequests)
    .set({ status: "completed", tokenHash: null, completedAt: now, updatedAt: now })
    .where(eq(privacyRequests.id, id))
  return privacyView(await loadPrivacyRequest(ctx, id))
}

/** Deletes the request and its export file. */
export async function removePrivacyRequest(
  ctx: ServiceContext,
  id: string,
): Promise<{ id: string }> {
  const row = await loadPrivacyRequest(ctx, id)
  if (row.fileKey) await ctx.platform.storage.delete(row.fileKey)
  await ctx.platform.db.client.delete(privacyRequests).where(eq(privacyRequests.id, id))
  return { id }
}
