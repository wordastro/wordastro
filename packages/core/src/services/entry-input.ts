// Entry input schemas and the helpers that turn input into columns.
import { createCoreRegistry, validateDocument } from "@wa/blocks"
import type { Entry } from "@wa/db"
import { entries } from "@wa/db"
import { loadClassValidator } from "@wa/style/delta"
import { and, eq, ne } from "drizzle-orm"
import { z } from "zod"
import { msg } from "../msg.ts"
import { type ServiceContext, ServiceError } from "./context.ts"

export const POST_FORMATS = [
  "standard",
  "aside",
  "chat",
  "gallery",
  "link",
  "image",
  "quote",
  "status",
  "video",
  "audio",
] as const

export const CONTENT_FORMATS = ["blocks", "markdown", "mdx", "html"] as const

const slug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(200)
const editable = {
  slug: slug.optional(),
  title: z.string().max(500).nullable().optional(),
  excerpt: z.string().max(5000).nullable().optional(),
  content: z.unknown().optional(),
  /** Switching formats (blocks → markdown) takes effect with the submitted content. */
  contentFormat: z.enum(CONTENT_FORMATS).optional(),
  data: z.record(z.string(), z.unknown()).optional(),
  /** Publishing goes through `publishEntry`; plain saves only move between these. */
  status: z.enum(["draft", "pending", "private"]).optional(),
  authorId: z.string().min(1).max(64).optional(),
  parentId: z.string().max(64).nullable().optional(),
  featuredMediaId: z.string().max(64).nullable().optional(),
  menuOrder: z.number().int().min(-100000).max(100000).optional(),
  template: z.string().max(200).nullable().optional(),
  postFormat: z.enum(POST_FORMATS).optional(),
  commentStatus: z.enum(["open", "closed"]).optional(),
  publishedAt: z.iso.datetime().nullable().optional(),
  /** Plain text in, stored as a hash; `null` removes the password. */
  password: z.string().min(1).max(200).nullable().optional(),
}

export const entryCreateSchema = z.object({
  collection: z.string().min(1).max(64),
  locale: z.string().min(2).max(35).optional(),
  ...editable,
})
export const entryUpdateSchema = z.object({ ...editable, version: z.number().int().optional() })
export const entryListSchema = z.object({
  collection: z.string().max(64).optional(),
  status: z.string().max(20).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().max(64).optional(),
})

export type EntryCreateInput = z.input<typeof entryCreateSchema>
export type EntryUpdateInput = z.input<typeof entryUpdateSchema>
export type EntryListInput = z.input<typeof entryListSchema>

export function slugify(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 200)
}

/** `UNIQUE(collection, slug, locale)` as a readable 409 (docs/03 `entries`). */
export async function assertSlugFree(
  ctx: ServiceContext,
  row: Pick<Entry, "collection" | "slug" | "locale">,
  id?: string,
) {
  const clash = await ctx.platform.db.client
    .select({ id: entries.id })
    .from(entries)
    .where(
      and(
        eq(entries.collection, row.collection),
        eq(entries.slug, row.slug),
        eq(entries.locale, row.locale),
        id ? ne(entries.id, id) : undefined,
      ),
    )
  if (clash.length > 0) throw slugConflict()
}

export const slugConflict = () =>
  new ServiceError(409, "SLUG_CONFLICT", msg("An entry with this slug already exists"))

/** Splits hook content back into the title/excerpt columns and custom field data. */
export function splitContent(content: Record<string, unknown>) {
  const { title, excerpt, ...data } = content
  const text = z.string().nullable().optional()
  if (!text.safeParse(title).success || !text.safeParse(excerpt).success) {
    throw new ServiceError(422, "VALIDATION_ERROR", msg("Title and excerpt must be text"))
  }
  return {
    title: title as string | null | undefined,
    excerpt: excerpt as string | null | undefined,
    data,
  }
}

export function submitted(input: {
  title?: string | null
  excerpt?: string | null
  data?: Record<string, unknown>
}) {
  return {
    ...input.data,
    ...(input.title !== undefined ? { title: input.title } : {}),
    ...(input.excerpt !== undefined ? { excerpt: input.excerpt } : {}),
  }
}

const COLUMN_KEYS = [
  "authorId",
  "parentId",
  "featuredMediaId",
  "menuOrder",
  "template",
  "postFormat",
  "commentStatus",
  "publishedAt",
] as const

/** The submitted plain columns (not title, excerpt, content, status, slug or password). */
export function plainColumns(input: Partial<Record<(typeof COLUMN_KEYS)[number], unknown>>) {
  const out: Partial<Pick<Entry, (typeof COLUMN_KEYS)[number]>> = {}
  for (const key of COLUMN_KEYS) {
    if (input[key] !== undefined) Object.assign(out, { [key]: input[key] })
  }
  return out
}

const blockRegistry = createCoreRegistry()

/**
 * Validates block content (docs/07 §5.8) and returns the normalised tree to store; 422 with
 * `content.<path>` fields on failure. "Additional CSS class" entries Tailwind does not know are
 * dropped (docs/08 §4.3). Other formats and empty content (`null`, or the "" the admin textarea
 * sends) pass through unchanged.
 */
export async function checkContent(format: string, content: unknown): Promise<unknown> {
  if (format !== "blocks" || content === null || content === undefined || content === "") {
    return content
  }
  const isValidClass = await loadClassValidator()
  const result = validateDocument(content, blockRegistry, { isValidClass })
  if (result.ok) return result.blocks
  const fields: Record<string, string> = {}
  for (const issue of result.issues) {
    fields[issue.path ? `content.${issue.path}` : "content"] = issue.message
  }
  throw new ServiceError(422, "VALIDATION_ERROR", msg("Invalid request"), fields)
}
