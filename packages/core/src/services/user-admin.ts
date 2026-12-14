// All Users actions (docs/06 §9): change role, delete with content attribution, password reset.
import {
  account,
  apiTokens,
  entries,
  media,
  nowIso,
  revisions,
  session,
  ulid,
  user,
  userMeta,
  verification,
} from "@wa/db"
import { and, count, eq, exists, inArray, notInArray } from "drizzle-orm"
import { alias } from "drizzle-orm/sqlite-core"
import { z } from "zod"
import { msg } from "../msg.ts"
import { notFound, parseInput, requireCan, type ServiceContext, ServiceError } from "./context.ts"
import { assertGrantable, loadUser, roleName, userIdSchema } from "./users.ts"

const ADMIN = "administrator"
/** Reset links last one hour, like Better Auth's default `resetPasswordTokenExpiresIn`. */
const RESET_SECONDS = 3600

export const userRoleSchema = z.object({
  ids: z.array(userIdSchema).min(1).max(100),
  role: roleName,
})
export const userDeleteSchema = z.object({
  ids: z.array(userIdSchema).min(1).max(100),
  reassignTo: userIdSchema.optional(),
})

export type UserRoleInput = z.input<typeof userRoleSchema>
export type UserDeleteInput = z.input<typeof userDeleteSchema>

const lastAdmin = () =>
  new ServiceError(409, "LAST_ADMINISTRATOR", msg("The site needs at least one administrator."))

/** True while an administrator outside `ids` remains; used in the write itself against races. */
function otherAdminExists(ctx: ServiceContext, ids: string[]) {
  const other = alias(user, "other_admin")
  return exists(
    ctx.platform.db.client
      .select({ id: other.id })
      .from(other)
      .where(and(eq(other.role, ADMIN), notInArray(other.id, ids))),
  )
}

async function adminsOutside(ctx: ServiceContext, ids: string[]): Promise<number> {
  const [row] = await ctx.platform.db.client
    .select({ total: count() })
    .from(user)
    .where(and(eq(user.role, ADMIN), notInArray(user.id, ids)))
  return row?.total ?? 0
}

/** Bulk "Change role to…"; never your own role, never above it, never the last administrator. */
export async function changeUserRoles(
  ctx: ServiceContext,
  input: UserRoleInput,
): Promise<{ count: number }> {
  const actor = requireCan(ctx, "users:promote")
  const { ids, role } = parseInput(userRoleSchema, input)
  if (ids.includes(actor.id)) {
    throw new ServiceError(409, "OWN_ROLE", msg("You cannot change your own role."))
  }
  await assertGrantable(ctx, role)
  if (role !== ADMIN && (await adminsOutside(ctx, ids)) === 0) throw lastAdmin()
  const changed = await ctx.platform.db.client
    .update(user)
    .set({ role, updatedAt: new Date() })
    .where(and(inArray(user.id, ids), role === ADMIN ? undefined : otherAdminExists(ctx, ids)))
    .returning({ id: user.id })
  return { count: changed.length }
}

/**
 * Deletes users. Their entries, revisions and media move to `reassignTo` in the same batch
 * (one transaction on SQLite and D1); without it the users may not own any entries.
 */
export async function deleteUsers(
  ctx: ServiceContext,
  input: UserDeleteInput,
): Promise<{ count: number }> {
  const actor = requireCan(ctx, "users:delete")
  const { ids: list, reassignTo } = parseInput(userDeleteSchema, input)
  const ids = [...new Set(list)]
  if (ids.includes(actor.id)) {
    throw new ServiceError(409, "CANNOT_DELETE_SELF", msg("You cannot delete your own account."))
  }
  const db = ctx.platform.db.client
  const targets = await db
    .select({ id: user.id, role: user.role })
    .from(user)
    .where(inArray(user.id, ids))
  if (targets.length !== ids.length) throw notFound("User")
  const invalid = (message: string) =>
    new ServiceError(422, "VALIDATION_ERROR", message, { reassignTo: message })
  if (reassignTo) {
    if (ids.includes(reassignTo)) throw invalid(msg("Attribute the content to a user who stays."))
    const [heir] = await db.select({ id: user.id }).from(user).where(eq(user.id, reassignTo))
    if (!heir) throw invalid(msg("Choose an existing user."))
  } else {
    const [owned] = await db
      .select({ total: count() })
      .from(entries)
      .where(inArray(entries.authorId, ids))
    if ((owned?.total ?? 0) > 0) throw invalid(msg("Choose a user to attribute the content to."))
  }
  if (targets.some((row) => row.role === ADMIN) && (await adminsOutside(ctx, ids)) === 0) {
    throw lastAdmin()
  }
  const writes: unknown[] = []
  if (reassignTo) {
    writes.push(
      db.update(entries).set({ authorId: reassignTo }).where(inArray(entries.authorId, ids)),
      db.update(revisions).set({ authorId: reassignTo }).where(inArray(revisions.authorId, ids)),
      db.update(media).set({ authorId: reassignTo }).where(inArray(media.authorId, ids)),
    )
  }
  // Explicit, because foreign keys may be off on some connections.
  writes.push(
    db.delete(session).where(inArray(session.userId, ids)),
    db.delete(account).where(inArray(account.userId, ids)),
    db.delete(apiTokens).where(inArray(apiTokens.userId, ids)),
    db.delete(userMeta).where(inArray(userMeta.userId, ids)),
    db.delete(user).where(and(inArray(user.id, ids), otherAdminExists(ctx, ids))),
  )
  await (db as unknown as { batch(items: readonly unknown[]): Promise<unknown[]> }).batch(writes)
  return { count: ids.length }
}

export interface PasswordResetResult {
  /** True when the link went out by email. */
  sent: boolean
  /** The one-time link, only when no mail provider is configured. */
  link?: string
}

/**
 * "Send password reset": stores a Better Auth `reset-password:<token>` verification, so the
 * link ends in Better Auth's own `POST /reset-password`, and mails it when mail is configured.
 */
export async function sendPasswordReset(
  ctx: ServiceContext,
  id: string,
  options: { origin: string },
): Promise<PasswordResetResult> {
  requireCan(ctx, "users:edit")
  const target = await loadUser(ctx, id)
  const bytes = crypto.getRandomValues(new Uint8Array(24))
  const token = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("")
  const now = new Date()
  await ctx.platform.db.client.insert(verification).values({
    id: ulid(),
    identifier: `reset-password:${token}`,
    value: target.id,
    expiresAt: new Date(now.getTime() + RESET_SECONDS * 1000),
    createdAt: now,
    updatedAt: now,
  })
  const link = `${options.origin}/wa-admin/reset-password?token=${token}`
  if (ctx.platform.features.mail) {
    await ctx.platform.mailer.send({
      to: target.email,
      subject: "Password reset",
      text: `Someone asked to reset the password for ${target.username} (sent ${nowIso().slice(0, 10)}).\n\nSet a new password within an hour:\n\n${link}`,
    })
    return { sent: true }
  }
  // shortcut: without a mail provider the admin gets the one-time link to hand over;
  // drop this branch once every profile has mail.
  return { sent: false, link }
}
