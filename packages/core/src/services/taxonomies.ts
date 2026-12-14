import { nowIso, type Taxonomy, type Term, taxonomies, terms, ulid } from "@wa/db"
import { asc, eq } from "drizzle-orm"
import { z } from "zod"
import { msg } from "../msg.ts"
import {
  invalidate,
  isUniqueViolation,
  notFound,
  parseInput,
  requireCan,
  type ServiceContext,
  ServiceError,
} from "./context.ts"

export const taxonomyCreateSchema = z.object({
  name: z
    .string()
    .regex(/^[a-z][a-z0-9_]*$/)
    .max(64),
  label: z.string().trim().min(1).max(200),
  labelSingular: z.string().trim().min(1).max(200),
  hierarchical: z.boolean().optional(),
  collections: z.array(z.string().max(64)).optional(),
})

const termFields = {
  slug: z
    .string()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .max(200),
  label: z.string().trim().min(1).max(200),
  description: z.string().max(2000).nullable().optional(),
  parentId: z.string().max(64).nullable().optional(),
}
export const termCreateSchema = z.object({
  ...termFields,
  locale: z.string().min(2).max(35).optional(),
})
export const termUpdateSchema = z.object(termFields).partial()

const slugConflict = () =>
  new ServiceError(409, "SLUG_CONFLICT", msg("A term with this slug already exists"))

export async function listTaxonomies(ctx: ServiceContext): Promise<Taxonomy[]> {
  requireCan(ctx, "content:read")
  return ctx.platform.db.client.select().from(taxonomies).orderBy(asc(taxonomies.name))
}

/** A taxonomy is part of the content schema, so it needs `schema:manage`. */
export async function createTaxonomy(
  ctx: ServiceContext,
  input: z.input<typeof taxonomyCreateSchema>,
): Promise<Taxonomy> {
  requireCan(ctx, "schema:manage")
  const data = parseInput(taxonomyCreateSchema, input)
  const now = nowIso()
  try {
    const [row] = await ctx.platform.db.client
      .insert(taxonomies)
      .values({
        name: data.name,
        label: data.label,
        labelSingular: data.labelSingular,
        hierarchical: data.hierarchical ?? false,
        collections: data.collections ?? [],
        translationGroup: data.name,
        source: "custom-fields",
        createdAt: now,
        updatedAt: now,
      })
      .returning()
    return row as Taxonomy
  } catch (error) {
    if (!isUniqueViolation(error)) throw error
    throw new ServiceError(409, "SLUG_CONFLICT", msg("A taxonomy with this name already exists"))
  }
}

export async function listTerms(ctx: ServiceContext, taxonomy: string): Promise<Term[]> {
  requireCan(ctx, "content:read")
  return ctx.platform.db.client
    .select()
    .from(terms)
    .where(eq(terms.taxonomy, taxonomy))
    .orderBy(asc(terms.sortOrder), asc(terms.label))
}

export async function getTaxonomy(ctx: ServiceContext, name: string): Promise<Taxonomy> {
  requireCan(ctx, "content:read")
  const [row] = await ctx.platform.db.client
    .select()
    .from(taxonomies)
    .where(eq(taxonomies.name, name))
  if (!row) throw notFound("Taxonomy")
  return row
}

export async function loadTerm(ctx: ServiceContext, id: string): Promise<Term> {
  const [row] = await ctx.platform.db.client.select().from(terms).where(eq(terms.id, id))
  if (!row) throw notFound("Term")
  return row
}

export async function getTerm(ctx: ServiceContext, id: string): Promise<Term> {
  requireCan(ctx, "content:read")
  return loadTerm(ctx, id)
}

/** A parent must be a term of the same taxonomy and not the term itself or a descendant. */
async function assertParent(ctx: ServiceContext, taxonomy: string, parentId: string, id?: string) {
  const rows = await ctx.platform.db.client.select().from(terms).where(eq(terms.taxonomy, taxonomy))
  const byId = new Map(rows.map((row) => [row.id, row]))
  const message = msg("Choose another term of this taxonomy as the parent")
  let at = byId.get(parentId)
  for (let steps = 0; at && at.id !== id && steps <= rows.length; steps += 1) {
    if (!at.parentId) return
    at = byId.get(at.parentId)
  }
  throw new ServiceError(422, "VALIDATION_ERROR", message, { parentId: message })
}

export async function createTerm(
  ctx: ServiceContext,
  taxonomy: string,
  input: z.input<typeof termCreateSchema>,
): Promise<Term> {
  requireCan(ctx, "taxonomies:manage")
  const data = parseInput(termCreateSchema, input)
  const db = ctx.platform.db.client
  const [owner] = await db.select().from(taxonomies).where(eq(taxonomies.name, taxonomy))
  if (!owner) throw notFound("Taxonomy")
  if (owner.hierarchical && data.parentId) await assertParent(ctx, taxonomy, data.parentId)
  const id = ulid()
  const now = nowIso()
  try {
    const [row] = await db
      .insert(terms)
      .values({
        id,
        taxonomy,
        slug: data.slug,
        label: data.label,
        description: data.description ?? null,
        parentId: owner.hierarchical ? (data.parentId ?? null) : null,
        locale: data.locale ?? "en",
        translationGroup: id,
        createdAt: now,
        updatedAt: now,
      })
      .returning()
    await invalidate(ctx, [`wa:term:${id}`])
    return row as Term
  } catch (error) {
    if (isUniqueViolation(error)) throw slugConflict()
    throw error
  }
}

export async function updateTerm(
  ctx: ServiceContext,
  id: string,
  input: z.input<typeof termUpdateSchema>,
): Promise<Term> {
  requireCan(ctx, "taxonomies:manage")
  const data = parseInput(termUpdateSchema, input)
  const current = await loadTerm(ctx, id)
  if (data.parentId) await assertParent(ctx, current.taxonomy, data.parentId, id)
  try {
    const [row] = await ctx.platform.db.client
      .update(terms)
      .set({ ...data, updatedAt: nowIso() })
      .where(eq(terms.id, current.id))
      .returning()
    await invalidate(ctx, [`wa:term:${id}`])
    return row as Term
  } catch (error) {
    if (isUniqueViolation(error)) throw slugConflict()
    throw error
  }
}
