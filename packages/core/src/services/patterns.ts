// Synced and reusable section patterns (docs/21 §5): stored in `patterns`, validated like design
// content, referenced from pages with `core/ref` and per-page `attrs.overrides`.
import type { BlockNode } from "@wa/blocks"
import { nowIso, type Pattern, patterns, ulid } from "@wa/db"
import type { Database } from "@wa/platform"
import { eq } from "drizzle-orm"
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
import { slugify } from "./entry-input.ts"
import { checkDesign, DESIGN_CACHE_TAG } from "./site-design.ts"

export const PATTERN_CACHE_TAG = "wa:patterns"

const fields = {
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).nullable().optional(),
  synced: z.boolean().optional(),
  keywords: z.array(z.string().trim().min(1).max(64)).max(20).optional(),
  categories: z.array(z.string().trim().min(1).max(64)).max(20).optional(),
}

export const patternCreateSchema = z.object({
  ...fields,
  content: z.array(z.unknown()).min(1).max(1000),
})

export const patternUpdateSchema = z
  .object({
    ...fields,
    content: z.array(z.unknown()).min(1).max(1000).optional(),
  })
  .partial()

export type PatternCreateInput = z.input<typeof patternCreateSchema>
export type PatternUpdateInput = z.input<typeof patternUpdateSchema>

export interface PatternView {
  id: string
  slug: string
  title: string
  description: string | null
  synced: boolean
  keywords: string[]
  categories: string[]
  content: BlockNode[]
  source: string
  createdAt: string
  updatedAt: string
}

function viewOf(row: Pattern): PatternView {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    synced: row.synced,
    keywords: row.keywords ?? [],
    categories: row.categories ?? [],
    content: Array.isArray(row.content) ? (row.content as BlockNode[]) : [],
    source: row.source,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

async function loadPatternRow(ctx: ServiceContext, id: string): Promise<Pattern> {
  const [row] = await ctx.platform.db.client.select().from(patterns).where(eq(patterns.id, id))
  if (!row) throw notFound("Pattern")
  return row
}

async function freeSlug(ctx: ServiceContext, title: string): Promise<string> {
  const base = slugify(title) || "pattern"
  const db = ctx.platform.db.client
  const [clash] = await db.select({ id: patterns.id }).from(patterns).where(eq(patterns.slug, base))
  return clash ? `${base}-${ulid().slice(-8).toLowerCase()}` : base
}

async function publishChange(ctx: ServiceContext, tags: string[]): Promise<void> {
  await invalidate(ctx, [PATTERN_CACHE_TAG, DESIGN_CACHE_TAG, ...tags])
}

export async function listPatterns(ctx: ServiceContext): Promise<PatternView[]> {
  requireCan(ctx, "content:read")
  const rows = await ctx.platform.db.client.select().from(patterns).orderBy(patterns.title)
  return rows.map(viewOf)
}

export async function getPattern(ctx: ServiceContext, id: string): Promise<PatternView> {
  requireCan(ctx, "content:read")
  return viewOf(await loadPatternRow(ctx, id))
}

export async function createPattern(
  ctx: ServiceContext,
  input: PatternCreateInput,
): Promise<PatternView> {
  requireCan(ctx, "patterns:manage")
  const data = parseInput(patternCreateSchema, input)
  const content = await checkDesign(data.content, ctx.platform.db)
  const db = ctx.platform.db.client
  const now = nowIso()
  const row: Pattern = {
    id: ulid(),
    slug: await freeSlug(ctx, data.title),
    title: data.title,
    description: data.description ?? null,
    keywords: data.keywords ?? null,
    categories: data.categories ?? null,
    content,
    synced: data.synced ?? false,
    source: "user",
    createdAt: now,
    updatedAt: now,
  }
  try {
    await db.insert(patterns).values(row)
  } catch (error) {
    if (!isUniqueViolation(error)) throw error
    throw new ServiceError(409, "SLUG_CONFLICT", msg("A pattern with this slug already exists"))
  }
  await publishChange(ctx, [])
  return viewOf(row)
}

export async function updatePattern(
  ctx: ServiceContext,
  id: string,
  input: PatternUpdateInput,
): Promise<PatternView> {
  requireCan(ctx, "patterns:manage")
  const current = await loadPatternRow(ctx, id)
  const data = parseInput(patternUpdateSchema, input)
  const content = data.content ? await checkDesign(data.content, ctx.platform.db) : current.content
  const now = nowIso()
  const next: Pattern = {
    ...current,
    title: data.title ?? current.title,
    description: data.description !== undefined ? data.description : current.description,
    keywords: data.keywords !== undefined ? data.keywords : current.keywords,
    categories: data.categories !== undefined ? data.categories : current.categories,
    synced: data.synced ?? current.synced,
    content,
    updatedAt: now,
  }
  await ctx.platform.db.client
    .update(patterns)
    .set({
      title: next.title,
      description: next.description,
      keywords: next.keywords,
      categories: next.categories,
      synced: next.synced,
      content: next.content,
      updatedAt: now,
    })
    .where(eq(patterns.id, id))
  await publishChange(ctx, [])
  return viewOf(next)
}

/** Copies a pattern's content and metadata under "<title> copy" (docs/20 patterns/:id/duplicate). */
export async function duplicatePattern(ctx: ServiceContext, id: string): Promise<PatternView> {
  requireCan(ctx, "patterns:manage")
  const source = await loadPatternRow(ctx, id)
  const title = `${source.title} copy`.slice(0, 200)
  const now = nowIso()
  const row: Pattern = {
    ...source,
    id: ulid(),
    slug: await freeSlug(ctx, title),
    title,
    content: source.content,
    createdAt: now,
    updatedAt: now,
  }
  await ctx.platform.db.client.insert(patterns).values(row)
  await publishChange(ctx, [])
  return viewOf(row)
}

export async function deletePattern(
  ctx: ServiceContext,
  id: string,
): Promise<{ id: string; deleted: true }> {
  requireCan(ctx, "patterns:manage")
  await loadPatternRow(ctx, id)
  await ctx.platform.db.client.delete(patterns).where(eq(patterns.id, id))
  await publishChange(ctx, [])
  return { id, deleted: true }
}

/** Runtime pattern lookup for `core/ref` rendering; validates stored content, returns null if gone. */
export async function loadPatternBlocks(db: Database, id: string): Promise<BlockNode[] | null> {
  const [row] = await db.client
    .select({ content: patterns.content })
    .from(patterns)
    .where(eq(patterns.id, id))
  if (!row || !Array.isArray(row.content)) return null
  return await checkDesign(row.content, db).catch(() => null)
}
