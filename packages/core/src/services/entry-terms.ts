// Term assignment of an entry (docs/03 §4 `entry_terms`); rows link translation groups.
import { entryTerms, nowIso, type Taxonomy, type Term, taxonomies, terms, ulid } from "@wa/db"
import { and, eq, inArray, sql } from "drizzle-orm"
import { z } from "zod"
import { msg } from "../msg.ts"
import { notFound, parseInput, requireCan, type ServiceContext, ServiceError } from "./context.ts"
import { assertCanEdit, canRead, invalidateIfLive, loadEntry } from "./entry-access.ts"
import { slugify } from "./entry-input.ts"

type BatchClient = { batch(items: readonly unknown[]): Promise<unknown[]> }

const termIdsSchema = z.array(z.string().min(1).max(64)).max(200)
const termNamesSchema = z.array(z.string().trim().min(1).max(200)).max(100)

/** Taxonomies attached to a collection, in name order. */
export async function taxonomiesFor(ctx: ServiceContext, collection: string): Promise<Taxonomy[]> {
  requireCan(ctx, "content:read")
  const rows = await ctx.platform.db.client.select().from(taxonomies).orderBy(taxonomies.name)
  return rows.filter((row) => row.active && row.collections.includes(collection))
}

/** Terms assigned to an entry, every taxonomy. */
export async function listEntryTerms(ctx: ServiceContext, entryId: string): Promise<Term[]> {
  requireCan(ctx, "content:read")
  const row = await loadEntry(ctx, entryId)
  if (!canRead(ctx, row)) throw notFound("Entry")
  return ctx.platform.db.client
    .select({ term: terms })
    .from(entryTerms)
    .innerJoin(
      terms,
      and(
        eq(terms.translationGroup, entryTerms.termGroup),
        eq(terms.taxonomy, entryTerms.taxonomy),
      ),
    )
    .where(eq(entryTerms.entryGroup, row.translationGroup))
    .then((rows) => rows.map((item) => item.term))
}

/** Term count = entries linked to the term's translation group. */
export function recountTerms(ctx: ServiceContext, taxonomy: string, groups: string[]) {
  return ctx.platform.db.client
    .update(terms)
    .set({
      // Raw names: an update's column references are not table-qualified.
      count: sql`(select count(*) from entry_terms where entry_terms.term_group = terms.translation_group and entry_terms.taxonomy = terms.taxonomy)`,
    })
    .where(and(eq(terms.taxonomy, taxonomy), inArray(terms.translationGroup, groups)))
}

/**
 * Replaces an entry's terms of one taxonomy with `termIds` (assign and unassign
 * in one call). Delete, insert and recount run in one batch.
 */
export async function setEntryTerms(
  ctx: ServiceContext,
  entryId: string,
  taxonomy: string,
  termIds: string[],
): Promise<Term[]> {
  requireCan(ctx, "taxonomies:assign")
  const ids = [...new Set(parseInput(termIdsSchema, termIds))]
  const row = await loadEntry(ctx, entryId)
  assertCanEdit(ctx, row)
  const db = ctx.platform.db.client
  const [owner] = await db.select().from(taxonomies).where(eq(taxonomies.name, taxonomy))
  if (!owner?.collections.includes(row.collection)) throw notFound("Taxonomy")
  const chosen = ids.length
    ? await db
        .select()
        .from(terms)
        .where(and(eq(terms.taxonomy, taxonomy), inArray(terms.id, ids)))
    : []
  if (chosen.length !== ids.length) {
    throw new ServiceError(422, "VALIDATION_ERROR", msg("Unknown term"), {
      termIds: msg("Unknown term"),
    })
  }
  const old = await db
    .select({ group: entryTerms.termGroup })
    .from(entryTerms)
    .where(and(eq(entryTerms.entryGroup, row.translationGroup), eq(entryTerms.taxonomy, taxonomy)))
  const now = nowIso()
  const groups = [
    ...new Set([...old.map((item) => item.group), ...chosen.map((t) => t.translationGroup)]),
  ]
  const items: unknown[] = [
    db
      .delete(entryTerms)
      .where(
        and(eq(entryTerms.entryGroup, row.translationGroup), eq(entryTerms.taxonomy, taxonomy)),
      ),
  ]
  if (chosen.length > 0) {
    items.push(
      db.insert(entryTerms).values(
        chosen.map((term, index) => ({
          entryGroup: row.translationGroup,
          termGroup: term.translationGroup,
          taxonomy,
          sortOrder: index,
          createdAt: now,
          updatedAt: now,
        })),
      ),
    )
  }
  if (groups.length > 0) items.push(recountTerms(ctx, taxonomy, groups))
  // shortcut: `batch` exists on every driver we use but not on the shared base type.
  await (db as unknown as BatchClient).batch(items)
  await invalidateIfLive(ctx, row)
  return chosen
}

/**
 * Term ids for typed names of a flat taxonomy (tags); missing names become new
 * terms, which `taxonomies:assign` allows, like a tag typed into the editor.
 */
export async function ensureTerms(
  ctx: ServiceContext,
  taxonomy: string,
  names: string[],
): Promise<string[]> {
  requireCan(ctx, "taxonomies:assign")
  const wanted = parseInput(termNamesSchema, names)
  const db = ctx.platform.db.client
  const [owner] = await db.select().from(taxonomies).where(eq(taxonomies.name, taxonomy))
  if (!owner) throw notFound("Taxonomy")
  const existing = await db.select().from(terms).where(eq(terms.taxonomy, taxonomy))
  const ids: string[] = []
  for (const name of wanted) {
    const slug = slugify(name)
    if (!slug) continue
    const found = existing.find(
      (term) => term.slug === slug || term.label.toLowerCase() === name.toLowerCase(),
    )
    if (found) {
      ids.push(found.id)
      continue
    }
    const id = ulid()
    const now = nowIso()
    const created = { id, taxonomy, slug, label: name, translationGroup: id, createdAt: now }
    await db
      .insert(terms)
      .values({ ...created, updatedAt: now })
      .onConflictDoNothing()
    const [stored] = await db
      .select()
      .from(terms)
      .where(and(eq(terms.taxonomy, taxonomy), eq(terms.slug, slug), eq(terms.locale, "en")))
    if (stored) {
      existing.push(stored)
      ids.push(stored.id)
    }
  }
  return [...new Set(ids)]
}
