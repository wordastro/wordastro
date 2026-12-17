import { type Entry, entries, nowIso, redirects, revisions, ulid } from "@wa/db"
import { and, eq, sql } from "drizzle-orm"
import { can } from "../auth/capabilities.ts"
import type { ContentItem } from "../hooks/types.ts"
import { msg } from "../msg.ts"
import { invalidate, notFound, requireCan, type ServiceContext, ServiceError } from "./context.ts"

/** Entry as returned by services; the password hash never leaves the server. */
export type EntryView = Omit<Entry, "password" | "styleCandidates"> & { hasPassword: boolean }

export function toView(row: Entry): EntryView {
  const { password, styleCandidates, ...rest } = row
  void styleCandidates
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

/** Old-slug redirect key read by the content resolver (docs/05 §7, G15). */
export const slugRedirectSource = (row: Pick<Entry, "collection" | "locale" | "slug">) =>
  `slug:${row.collection}:${row.locale}:${row.slug}`

type BatchClient = { batch(items: readonly unknown[]): Promise<unknown[]> }
const value = (param: unknown, name: string) => sql`${param}`.as(name)
const json = (value: unknown) =>
  value === null || value === undefined ? null : JSON.stringify(value)

/**
 * Applies `changes` and stores a snapshot of the result as a revision in one
 * batch (one transaction on libSQL and D1). Both statements are guarded by
 * the read `version`, so a lost race writes nothing and answers 409.
 * A published entry whose slug changes also gets an old-slug 301.
 */
export async function writeEntryWithRevision(
  ctx: ServiceContext,
  row: Entry,
  changes: Partial<Entry>,
  kind: string,
  revisionId: string = ulid(),
  extra: readonly unknown[] = [],
): Promise<Entry> {
  const db = ctx.platform.db.client
  const next = { ...row, ...changes }
  const now = nowIso()
  const guard = and(eq(entries.id, row.id), eq(entries.version, row.version))
  const items: unknown[] = [
    // Every column, in table order: Drizzle's insert-select requires it.
    db.insert(revisions).select(
      db
        .select({
          id: value(revisionId, "id"),
          entryId: entries.id,
          kind: value(kind, "kind"),
          title: value(next.title, "title"),
          excerpt: value(next.excerpt, "excerpt"),
          content: value(json(next.content), "content"),
          data: value(json(next.data), "data"),
          meta: value(json({ contentFormat: next.contentFormat }), "meta"),
          authorId: value(ctx.user?.id ?? null, "author_id"),
          note: value(null, "note"),
          createdAt: value(now, "created_at"),
          updatedAt: value(now, "updated_at"),
        })
        .from(entries)
        .where(guard),
    ),
    db
      .update(entries)
      .set({ ...changes, version: row.version + 1, updatedAt: now })
      .where(guard)
      .returning(),
  ]
  if (row.status === "published" && next.slug !== row.slug) {
    // Written even on a lost race: the old slug did belong to this entry.
    items.push(
      db
        .insert(redirects)
        .values({
          id: ulid(),
          source: slugRedirectSource(row),
          target: `entry:${row.id}`,
          match: "slug",
          code: 301,
          category: "slug",
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [redirects.source, redirects.match],
          set: { target: `entry:${row.id}`, updatedAt: now },
        }),
    )
  }
  items.push(...extra)
  // shortcut: `batch` exists on every driver we use (libSQL, D1, sqlite-proxy) but not on the shared base type.
  const results = await (db as unknown as BatchClient).batch(items)
  const updated = (results[1] as Entry[])[0]
  if (!updated) {
    throw new ServiceError(409, "VERSION_CONFLICT", msg("The entry was changed by someone else"))
  }
  return updated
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
    throw new ServiceError(409, "VERSION_CONFLICT", msg("The entry was changed by someone else"))
  }
  return updated as Entry
}
