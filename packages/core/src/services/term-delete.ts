// Term deletion and the default category rule (docs/03 §4, docs/06 §3.3).
import { DEFAULT_CATEGORY_OPTION, entryTerms, nowIso, options, terms } from "@wa/db"
import { and, eq, ne, notInArray, sql } from "drizzle-orm"
import { msg } from "../msg.ts"
import { invalidate, requireCan, type ServiceContext, ServiceError } from "./context.ts"
import { recountTerms } from "./entry-terms.ts"
import { loadTerm } from "./taxonomies.ts"

const DEFAULT_TAXONOMY = "category"

/** The `site:default_category` term id, when the option is set (docs/03 §4). */
export async function defaultCategoryId(ctx: ServiceContext): Promise<string | null> {
  const [row] = await ctx.platform.db.client
    .select()
    .from(options)
    .where(eq(options.key, DEFAULT_CATEGORY_OPTION))
  return typeof row?.value === "string" && row.value ? row.value : null
}

/**
 * Deletes a term, its links and lifts its children to its parent. The default
 * category cannot be deleted; entries left without a category move to it.
 */
export async function deleteTerm(ctx: ServiceContext, id: string): Promise<void> {
  requireCan(ctx, "taxonomies:manage")
  const term = await loadTerm(ctx, id)
  const db = ctx.platform.db.client
  const fallbackId = term.taxonomy === DEFAULT_TAXONOMY ? await defaultCategoryId(ctx) : null
  if (fallbackId === id) {
    throw new ServiceError(409, "DEFAULT_TERM", msg("The default category cannot be deleted"))
  }
  const [fallback] = fallbackId ? await db.select().from(terms).where(eq(terms.id, fallbackId)) : []
  const linked = and(
    eq(entryTerms.termGroup, term.translationGroup),
    eq(entryTerms.taxonomy, term.taxonomy),
  )
  const items: unknown[] = []
  if (fallback) {
    const now = nowIso()
    // Entries whose only category is this one; selected before the links go.
    const others = db
      .select({ group: entryTerms.entryGroup })
      .from(entryTerms)
      .where(
        and(
          eq(entryTerms.taxonomy, term.taxonomy),
          ne(entryTerms.termGroup, term.translationGroup),
        ),
      )
    items.push(
      db
        .insert(entryTerms)
        .select(
          db
            .select({
              entryGroup: entryTerms.entryGroup,
              termGroup: sql`${fallback.translationGroup}`.as("term_group"),
              taxonomy: entryTerms.taxonomy,
              sortOrder: sql`0`.as("sort_order"),
              createdAt: sql`${now}`.as("created_at"),
              updatedAt: sql`${now}`.as("updated_at"),
            })
            .from(entryTerms)
            .where(and(linked, notInArray(entryTerms.entryGroup, others))),
        )
        .onConflictDoNothing(),
    )
  }
  items.push(
    db.delete(entryTerms).where(linked),
    db.update(terms).set({ parentId: term.parentId }).where(eq(terms.parentId, id)),
    db.delete(terms).where(eq(terms.id, id)),
  )
  if (fallback) items.push(recountTerms(ctx, term.taxonomy, [fallback.translationGroup]))
  // shortcut: `batch` exists on every driver we use but not on the shared base type.
  await (db as unknown as { batch(items: readonly unknown[]): Promise<unknown[]> }).batch(items)
  await invalidate(ctx, [`wa:term:${id}`])
}
