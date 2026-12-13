import { type Entry, entries, nowIso, revisions, ulid } from "@wa/db"
import { and, eq } from "drizzle-orm"
import { can } from "../auth/capabilities.ts"
import type { ContentItem } from "../hooks/types.ts"
import { invalidate, notFound, requireCan, type ServiceContext, ServiceError } from "./context.ts"

/** Entry as returned by services; the password hash never leaves the server. */
export type EntryView = Omit<Entry, "password"> & { hasPassword: boolean }

export function toView(row: Entry): EntryView {
  const { password, ...rest } = row
  return { ...rest, hasPassword: password !== null }
}

export function toItem(row: Entry): ContentItem {
  return {
    id: row.id,
    collection: row.collection,
    slug: row.slug,
    status: row.status,
    title: row.title,
    data: row.data ?? {},
  }
}

/** Loads an entry; `trashed` selects entries in the trash instead of live ones. */
export async function loadEntry(ctx: ServiceContext, id: string, trashed = false): Promise<Entry> {
  const [row] = await ctx.platform.db.client.select().from(entries).where(eq(entries.id, id))
  if (!row || (row.deletedAt !== null) !== trashed) throw notFound("Entry")
  return row
}

/** Published needs `content:read`; drafts need `read_drafts` (own) or `edit_others`. */
export function canRead(ctx: ServiceContext, row: Entry): boolean {
  if (row.status === "published") return can(ctx.user, "content:read")
  if (row.authorId === ctx.user?.id) return can(ctx.user, "content:read_drafts")
  return can(ctx.user, "content:edit_others")
}

/** Editing: own or others (docs/04 §4); a published entry also needs `edit_published`. */
export function assertCanEdit(ctx: ServiceContext, row: Entry): void {
  requireCan(ctx, "content:edit_others", row)
  if (row.status === "published") requireCan(ctx, "content:edit_published", row)
}

/** Trash and restore: owners need `edit_own`, others' entries need `delete_others`. */
export function assertCanTrash(ctx: ServiceContext, row: Entry): void {
  const owned = ctx.user !== null && row.authorId === ctx.user.id
  requireCan(ctx, owned ? "content:edit_own" : "content:delete_others", row)
}

/** Public cache tags of an entry (docs/05 §8). */
export function entryTags(row: Entry): string[] {
  return [`wa:entry:${row.id}`, `wa:collection:${row.collection}`]
}

/** Only changes visible to visitors purge the cache. */
export async function invalidateIfLive(ctx: ServiceContext, ...rows: Entry[]): Promise<void> {
  if (rows.some((row) => row.status === "published"))
    await invalidate(ctx, entryTags(rows[0] as Entry))
}

/** Stores a snapshot of the entry as a revision (docs/03 `revisions`). */
export async function addRevision(ctx: ServiceContext, row: Entry, kind: string): Promise<string> {
  const id = ulid()
  const now = nowIso()
  await ctx.platform.db.client.insert(revisions).values({
    id,
    entryId: row.id,
    kind,
    title: row.title,
    excerpt: row.excerpt,
    content: row.content,
    data: row.data,
    authorId: ctx.user?.id ?? null,
    createdAt: now,
    updatedAt: now,
  })
  return id
}

/**
 * Writes `changes` only if the entry still has `version`, bumping it; a lost
 * race is a 409 so concurrent edits never overwrite each other.
 */
export async function writeEntry(
  ctx: ServiceContext,
  row: Entry,
  changes: Partial<Entry>,
): Promise<Entry> {
  const [updated] = await ctx.platform.db.client
    .update(entries)
    .set({ ...changes, version: row.version + 1, updatedAt: nowIso() })
    .where(and(eq(entries.id, row.id), eq(entries.version, row.version)))
    .returning()
  if (!updated) {
    throw new ServiceError(409, "VERSION_CONFLICT", "The entry was changed by someone else")
  }
  return updated as Entry
}
