import { entries, options, revisions } from "@wa/db"
import { desc, eq, inArray, isNotNull, or } from "drizzle-orm"
import type { ServiceContext } from "./context.ts"

export const REVISIONS_KEEP_OPTION = "site:revisions_keep"

/** `site:revisions_keep`; 0 (the default) keeps every revision. */
export async function revisionsKeep(ctx: ServiceContext): Promise<number> {
  const [row] = await ctx.platform.db.client
    .select({ value: options.value })
    .from(options)
    .where(eq(options.key, REVISIONS_KEEP_OPTION))
  const keep = Number(row?.value ?? 0)
  return Number.isInteger(keep) && keep > 0 ? keep : 0
}

/**
 * The `revisions_cleanup` job: keeps the newest `keep` revisions per entry and never
 * deletes an entry's live or draft revision. Returns the number of deleted rows.
 * shortcut: loads every revision id into memory, page through entries when sites get large.
 */
export async function cleanupRevisions(ctx: ServiceContext): Promise<{ deleted: number }> {
  const keep = await revisionsKeep(ctx)
  if (keep === 0) return { deleted: 0 }
  const db = ctx.platform.db.client
  const pinnedRows = await db
    .select({ live: entries.liveRevisionId, draft: entries.draftRevisionId })
    .from(entries)
    .where(or(isNotNull(entries.liveRevisionId), isNotNull(entries.draftRevisionId)))
  const pinned = new Set(pinnedRows.flatMap((row) => [row.live, row.draft]))
  const rows = await db
    .select({ id: revisions.id, entryId: revisions.entryId })
    .from(revisions)
    .orderBy(revisions.entryId, desc(revisions.createdAt), desc(revisions.id))
  const seen = new Map<string, number>()
  const doomed: string[] = []
  for (const row of rows) {
    const rank = (seen.get(row.entryId) ?? 0) + 1
    seen.set(row.entryId, rank)
    if (rank > keep && !pinned.has(row.id)) doomed.push(row.id)
  }
  // D1 caps bound parameters per statement, so delete in small chunks.
  for (let start = 0; start < doomed.length; start += 50) {
    await db.delete(revisions).where(inArray(revisions.id, doomed.slice(start, start + 50)))
  }
  return { deleted: doomed.length }
}
