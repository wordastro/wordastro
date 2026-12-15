import {
  collections,
  entries,
  fieldGroups,
  menus,
  options,
  patterns,
  type SeedData,
  seed,
  seedSchema,
  taxonomies,
  terms,
  themeTemplateParts,
  themeTemplates,
  user,
} from "@wa/db"
import { and, eq, inArray } from "drizzle-orm"
import { msg } from "../msg.ts"
import { requireCan, type ServiceContext, ServiceError } from "./context.ts"

/** Upload cap for an import file (10 MB). */
export const IMPORT_MAX_BYTES = 10 * 1024 * 1024

export interface ImportConflict {
  kind:
    | "collection"
    | "taxonomy"
    | "term"
    | "entry"
    | "menu"
    | "fieldGroup"
    | "pattern"
    | "template"
    | "templatePart"
  /** `collection/slug`, `taxonomy/slug` or the plain slug or name. */
  key: string
}

export interface ImportPlan {
  counts: {
    collections: number
    fields: number
    taxonomies: number
    terms: number
    entries: number
    menus: number
    fieldGroups: number
    patterns: number
    templates: number
    templateParts: number
    options: number
  }
  /** Items that already exist by slug; the import keeps the stored ones and skips these. */
  conflicts: ImportConflict[]
}

const invalid = (message: string) =>
  new ServiceError(422, "VALIDATION_ERROR", message, { file: message })

/** Size check, JSON parse and seed schema validation of an uploaded file. */
export function parseImportFile(text: string): SeedData {
  if (new TextEncoder().encode(text).byteLength > IMPORT_MAX_BYTES) {
    throw new ServiceError(413, "PAYLOAD_TOO_LARGE", "The file is larger than 10 MB")
  }
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw invalid(msg("The file is not valid JSON."))
  }
  const parsed = seedSchema.safeParse(raw)
  if (!parsed.success) throw invalid(msg("The file is not a valid seed JSON file."))
  return parsed.data
}

async function findConflicts(ctx: ServiceContext, data: SeedData): Promise<ImportConflict[]> {
  const db = ctx.platform.db.client
  const out: ImportConflict[] = []
  const slugs = data.collections.map((item) => item.slug)
  if (slugs.length > 0) {
    const rows = await db
      .select({ slug: collections.slug })
      .from(collections)
      .where(inArray(collections.slug, slugs))
    for (const row of rows) out.push({ kind: "collection", key: row.slug })
  }
  const names = data.taxonomies.map((item) => item.name)
  if (names.length > 0) {
    const rows = await db
      .select({ name: taxonomies.name })
      .from(taxonomies)
      .where(inArray(taxonomies.name, names))
    for (const row of rows) out.push({ kind: "taxonomy", key: row.name })
  }
  for (const item of data.terms) {
    const [row] = await db
      .select({ id: terms.id })
      .from(terms)
      .where(
        and(
          eq(terms.taxonomy, item.taxonomy),
          eq(terms.slug, item.slug),
          eq(terms.locale, item.locale ?? "en"),
        ),
      )
    if (row) out.push({ kind: "term", key: `${item.taxonomy}/${item.slug}` })
  }
  for (const item of data.menus) {
    const [row] = await db.select({ name: menus.name }).from(menus).where(eq(menus.name, item.name))
    if (row) out.push({ kind: "menu", key: item.name })
  }
  for (const item of data.fieldGroups) {
    if (!item.key) continue
    const [row] = await db
      .select({ key: fieldGroups.key })
      .from(fieldGroups)
      .where(eq(fieldGroups.key, item.key))
    if (row) out.push({ kind: "fieldGroup", key: item.key })
  }
  for (const item of data.patterns) {
    const [row] = await db
      .select({ slug: patterns.slug })
      .from(patterns)
      .where(eq(patterns.slug, item.slug))
    if (row) out.push({ kind: "pattern", key: item.slug })
  }
  for (const item of data.templates) {
    const [row] = await db
      .select({ slug: themeTemplates.slug })
      .from(themeTemplates)
      .where(and(eq(themeTemplates.theme, item.theme), eq(themeTemplates.slug, item.slug)))
    if (row) out.push({ kind: "template", key: `${item.theme}/${item.slug}` })
  }
  for (const item of data.templateParts) {
    const [row] = await db
      .select({ slug: themeTemplateParts.slug })
      .from(themeTemplateParts)
      .where(and(eq(themeTemplateParts.theme, item.theme), eq(themeTemplateParts.slug, item.slug)))
    if (row) out.push({ kind: "templatePart", key: `${item.theme}/${item.slug}` })
  }
  for (const [collection, items] of Object.entries(data.content)) {
    for (const item of items) {
      const [row] = await db
        .select({ id: entries.id })
        .from(entries)
        .where(
          and(
            eq(entries.collection, collection),
            eq(entries.slug, item.slug),
            eq(entries.locale, item.locale ?? "en"),
          ),
        )
      if (row) out.push({ kind: "entry", key: `${collection}/${item.slug}` })
    }
  }
  return out
}

/** Dry run: what the file holds and which slugs already exist. */
export async function planImport(ctx: ServiceContext, text: string): Promise<ImportPlan> {
  requireCan(ctx, "tools:import")
  const data = parseImportFile(text)
  const entryCount = Object.values(data.content).reduce((sum, items) => sum + items.length, 0)
  return {
    counts: {
      collections: data.collections.length,
      fields: data.fields.length,
      taxonomies: data.taxonomies.length,
      terms: data.terms.length,
      entries: entryCount,
      menus: data.menus.length,
      fieldGroups: data.fieldGroups.length,
      patterns: data.patterns.length,
      templates: data.templates.length,
      templateParts: data.templateParts.length,
      options: Object.keys(data.options).length,
    },
    conflicts: await findConflicts(ctx, data),
  }
}

export interface ImportResult {
  imported: {
    collections: number
    fields: number
    taxonomies: number
    terms: number
    entries: number
    menus: number
    fieldGroups: number
    patterns: number
    templates: number
    templateParts: number
    options: number
  }
  skipped: number
}

/**
 * Loads the file through `seed()`. Existing entries and the fields of existing collections
 * are skipped (seed inserts those without a conflict clause); collections, taxonomies and
 * terms are insert-or-ignore in `seed()` already. Unknown authors become the importer.
 */
export async function runImport(ctx: ServiceContext, text: string): Promise<ImportResult> {
  const actor = requireCan(ctx, "tools:import")
  const data = parseImportFile(text)
  const conflicts = await findConflicts(ctx, data)
  const has = (kind: ImportConflict["kind"], key: string) =>
    conflicts.some((item) => item.kind === kind && item.key === key)

  const authorIds = [
    ...new Set(Object.values(data.content).flatMap((items) => items.map((item) => item.authorId))),
  ].filter((id): id is string => typeof id === "string")
  const known = new Set(
    authorIds.length === 0
      ? []
      : (
          await ctx.platform.db.client
            .select({ id: user.id })
            .from(user)
            .where(inArray(user.id, authorIds))
        ).map((row) => row.id),
  )
  const content: SeedData["content"] = {}
  for (const [collection, items] of Object.entries(data.content)) {
    content[collection] = items
      .filter((item) => !has("entry", `${collection}/${item.slug}`))
      .map((item) => ({
        ...item,
        authorId: item.authorId && known.has(item.authorId) ? item.authorId : actor.id,
      }))
  }
  const fields = data.fields.filter(
    (item) => !item.collectionSlug || !has("collection", item.collectionSlug),
  )
  const optionKeys = Object.keys(data.options)
  const existingOptions = new Set(
    optionKeys.length === 0
      ? []
      : (
          await ctx.platform.db.client
            .select({ key: options.key })
            .from(options)
            .where(inArray(options.key, optionKeys))
        ).map((row) => row.key),
  )
  const result = await seed(ctx.platform.db, {
    ...data,
    fields,
    content,
    options: Object.fromEntries(
      Object.entries(data.options).filter(([key]) => !existingOptions.has(key)),
    ),
  })
  const skipped = conflicts.length
  return {
    imported: {
      collections:
        result.collections - conflicts.filter((item) => item.kind === "collection").length,
      fields: result.fields,
      taxonomies: result.taxonomies - conflicts.filter((item) => item.kind === "taxonomy").length,
      terms: result.terms - conflicts.filter((item) => item.kind === "term").length,
      entries: result.entries,
      menus: result.menus,
      fieldGroups: result.fieldGroups,
      patterns: result.patterns,
      templates: result.templates,
      templateParts: result.templateParts,
      options: result.options,
    },
    skipped,
  }
}
