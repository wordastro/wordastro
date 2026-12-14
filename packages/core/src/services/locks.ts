// Edit locks (docs/07 §4.8): one editor per entry/locale with a 30 s heartbeat. A stale lock is
// treated as free; another user can take over explicitly (`steal: true`).
import { editLocks, nowIso, user } from "@wa/db"
import { and, eq } from "drizzle-orm"
import { msg } from "../msg.ts"
import { requireCan, type ServiceContext, ServiceError } from "./context.ts"
import { assertCanEdit, canRead, loadEntry } from "./entry-access.ts"

export const EDIT_LOCK_TTL_MS = 30_000

export interface EditLockView {
  entryId: string
  locale: string
  userId: string
  userName: string
  expiresAt: string
  mine: boolean
}

async function nameOf(ctx: ServiceContext, userId: string): Promise<string> {
  const [row] = await ctx.platform.db.client
    .select({ name: user.name })
    .from(user)
    .where(eq(user.id, userId))
  return row?.name ?? "Another user"
}

function active(expiresAt: string, now: string): boolean {
  return Date.parse(expiresAt) > Date.parse(now)
}

/** The active lock on an entry's locale, or null; read access is required. */
export async function getEditLock(
  ctx: ServiceContext,
  entryId: string,
): Promise<EditLockView | null> {
  const row = await loadEntry(ctx, entryId)
  if (!canRead(ctx, row)) throw new ServiceError(404, "NOT_FOUND", "Entry not found")
  const [lock] = await ctx.platform.db.client
    .select()
    .from(editLocks)
    .where(and(eq(editLocks.entryId, entryId), eq(editLocks.locale, row.locale)))
  if (!lock || !active(lock.expiresAt, nowIso())) return null
  return {
    entryId,
    locale: lock.locale,
    userId: lock.userId,
    userName: await nameOf(ctx, lock.userId),
    expiresAt: lock.expiresAt,
    mine: ctx.user?.id === lock.userId,
  }
}

/** Acquires or refreshes the lock; 409 with `lockedBy` while another user holds it. */
export async function acquireEditLock(
  ctx: ServiceContext,
  entryId: string,
  input: { locale?: string; steal?: boolean } = {},
): Promise<EditLockView> {
  const row = await loadEntry(ctx, entryId)
  assertCanEdit(ctx, row)
  const actor = requireCan(ctx, "content:edit_own")
  const locale = input.locale ?? row.locale
  const db = ctx.platform.db.client
  const now = nowIso()
  const expiresAt = new Date(Date.now() + EDIT_LOCK_TTL_MS).toISOString()
  const [existing] = await db
    .select()
    .from(editLocks)
    .where(and(eq(editLocks.entryId, entryId), eq(editLocks.locale, locale)))
  if (existing && existing.userId !== actor.id && active(existing.expiresAt, now) && !input.steal) {
    const lockedBy = await nameOf(ctx, existing.userId)
    throw new ServiceError(409, "EDIT_LOCKED", msg("This entry is being edited by another user"), {
      lockedBy,
    })
  }
  if (existing) {
    await db
      .update(editLocks)
      .set({ userId: actor.id, expiresAt, updatedAt: now })
      .where(and(eq(editLocks.entryId, entryId), eq(editLocks.locale, locale)))
  } else {
    await db.insert(editLocks).values({
      entryId,
      locale,
      userId: actor.id,
      expiresAt,
      createdAt: now,
      updatedAt: now,
    })
  }
  return {
    entryId,
    locale,
    userId: actor.id,
    userName: await nameOf(ctx, actor.id),
    expiresAt,
    mine: true,
  }
}

/** Releases the caller's own lock; another user's lock is left untouched. */
export async function releaseEditLock(
  ctx: ServiceContext,
  entryId: string,
  input: { locale?: string } = {},
): Promise<{ released: boolean }> {
  requireCan(ctx, "content:edit_own")
  const row = await loadEntry(ctx, entryId)
  const locale = input.locale ?? row.locale
  const db = ctx.platform.db.client
  const [existing] = await db
    .select()
    .from(editLocks)
    .where(and(eq(editLocks.entryId, entryId), eq(editLocks.locale, locale)))
  if (!existing || existing.userId !== ctx.user?.id) return { released: false }
  await db
    .delete(editLocks)
    .where(and(eq(editLocks.entryId, entryId), eq(editLocks.locale, locale)))
  return { released: true }
}

/** Throws 409 while another user holds an active lock on this entry; used by writes. */
export async function assertNotLocked(
  ctx: ServiceContext,
  entryId: string,
  locale: string,
): Promise<void> {
  const [lock] = await ctx.platform.db.client
    .select()
    .from(editLocks)
    .where(and(eq(editLocks.entryId, entryId), eq(editLocks.locale, locale)))
  if (!lock || lock.userId === ctx.user?.id || !active(lock.expiresAt, nowIso())) return
  throw new ServiceError(409, "EDIT_LOCKED", msg("This entry is being edited by another user"), {
    lockedBy: await nameOf(ctx, lock.userId),
  })
}
