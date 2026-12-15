import { type Collection, collections, entries, type Field, fields, nowIso, ulid } from "@wa/db"
import { asc, count, eq } from "drizzle-orm"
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

const RESERVED = new Set(["wa", "api", "admin", "media", "wa_admin", "wa_api", "public", "feed"])

const fieldInput = z.object({
  slug: z.string().regex(/^[a-z][a-z0-9_]*$/),
  label: z.string().trim().min(1).max(200),
  type: z.string().min(1).max(40),
  required: z.boolean().optional(),
  instructions: z.string().trim().max(1000).optional(),
  defaultValue: z.unknown().optional(),
  validation: z.record(z.string(), z.unknown()).optional(),
  options: z.unknown().optional(),
})

const collectionFields = {
  label: z.string().trim().min(1).max(200),
  labelSingular: z.string().trim().min(1).max(200),
  description: z.string().max(2000).nullable().optional(),
  supports: z.array(z.string()).optional(),
  hierarchical: z.boolean().optional(),
  urlPattern: z.string().max(200).nullable().optional(),
}

export const collectionCreateSchema = z.object({
  slug: z
    .string()
    .regex(/^[a-z][a-z0-9_]{0,62}$/)
    .refine((slug) => !RESERVED.has(slug), msg("Reserved collection name")),
  ...collectionFields,
  fields: z.array(fieldInput).max(200).optional(),
})

export const collectionUpdateSchema = z.object(collectionFields).partial()

export type CollectionCreateInput = z.input<typeof collectionCreateSchema>
export type CollectionUpdateInput = z.input<typeof collectionUpdateSchema>
export type CollectionWithFields = Collection & { fields: Field[] }

/** Collection with its fields, without a capability check (internal use by other services). */
export async function loadCollection(
  ctx: ServiceContext,
  slug: string,
): Promise<CollectionWithFields | null> {
  const db = ctx.platform.db.client
  const [row] = await db.select().from(collections).where(eq(collections.slug, slug))
  if (!row) return null
  const list = await db
    .select()
    .from(fields)
    .where(eq(fields.collectionId, row.id))
    .orderBy(asc(fields.sortOrder))
  return { ...row, fields: list }
}

export async function listCollections(ctx: ServiceContext): Promise<Collection[]> {
  requireCan(ctx, "content:read")
  return ctx.platform.db.client.select().from(collections).orderBy(asc(collections.sortOrder))
}

export async function getCollection(
  ctx: ServiceContext,
  slug: string,
): Promise<CollectionWithFields> {
  requireCan(ctx, "content:read")
  const found = await loadCollection(ctx, slug)
  if (!found) throw notFound("Collection")
  return found
}

/** Schema changes need `schema:manage` (docs/04 §4). */
export async function createCollection(
  ctx: ServiceContext,
  input: CollectionCreateInput,
): Promise<CollectionWithFields> {
  requireCan(ctx, "schema:manage")
  const data = parseInput(collectionCreateSchema, input)
  const db = ctx.platform.db.client
  const now = nowIso()
  const id = ulid()
  try {
    await db.insert(collections).values({
      id,
      slug: data.slug,
      label: data.label,
      labelSingular: data.labelSingular,
      description: data.description ?? null,
      supports: data.supports ?? [],
      hierarchical: data.hierarchical ?? false,
      urlPattern: data.urlPattern ?? null,
      source: "custom-fields",
      createdAt: now,
      updatedAt: now,
    })
  } catch (error) {
    if (!isUniqueViolation(error)) throw error
    throw new ServiceError(409, "SLUG_CONFLICT", msg("A collection with this slug already exists"))
  }
  for (const [index, field] of (data.fields ?? []).entries()) {
    await db.insert(fields).values({
      id: ulid(),
      collectionId: id,
      slug: field.slug,
      label: field.label,
      type: field.type,
      required: field.required ?? false,
      instructions: field.instructions ?? null,
      defaultValue: field.defaultValue ?? null,
      validation: field.validation ?? null,
      options: (field.options as Record<string, unknown> | undefined) ?? null,
      sortOrder: index,
      createdAt: now,
      updatedAt: now,
    })
  }
  await invalidate(ctx, [`wa:collection:${data.slug}`])
  return (await loadCollection(ctx, data.slug)) as CollectionWithFields
}

export async function updateCollection(
  ctx: ServiceContext,
  slug: string,
  input: CollectionUpdateInput,
): Promise<CollectionWithFields> {
  requireCan(ctx, "schema:manage")
  const data = parseInput(collectionUpdateSchema, input)
  const found = await loadCollection(ctx, slug)
  if (!found) throw notFound("Collection")
  await ctx.platform.db.client
    .update(collections)
    .set({ ...data, updatedAt: nowIso() })
    .where(eq(collections.id, found.id))
  await invalidate(ctx, [`wa:collection:${slug}`])
  return (await loadCollection(ctx, slug)) as CollectionWithFields
}

/** Refuses while entries (including trashed ones) still reference the collection. */
export async function deleteCollection(ctx: ServiceContext, slug: string): Promise<void> {
  requireCan(ctx, "schema:manage")
  const db = ctx.platform.db.client
  const found = await loadCollection(ctx, slug)
  if (!found) throw notFound("Collection")
  const [usage] = await db
    .select({ total: count() })
    .from(entries)
    .where(eq(entries.collection, slug))
  if ((usage?.total ?? 0) > 0) {
    throw new ServiceError(
      409,
      "COLLECTION_NOT_EMPTY",
      msg("Delete the collection's entries first"),
    )
  }
  await db.delete(collections).where(eq(collections.id, found.id))
  await invalidate(ctx, [`wa:collection:${slug}`])
}
