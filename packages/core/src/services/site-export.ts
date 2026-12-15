import { createCoreRegistry, toMarkdown, validateDocument } from "@wa/blocks"
import {
  collections,
  entries,
  entryTerms,
  fieldGroups,
  fields,
  menuItems,
  menuLocations,
  menus,
  options,
  patterns,
  type SeedData,
  taxonomies,
  terms,
  themeTemplateParts,
  themeTemplates,
} from "@wa/db"
import { and, asc, eq, gte, inArray, isNull, like, lt, type SQL } from "drizzle-orm"
import { z } from "zod"
import { parseInput, requireCan, type ServiceContext } from "./context.ts"

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)

export const exportSchema = z.object({
  /** `all` or one collection slug. */
  content: z
    .string()
    .regex(/^[a-z][a-z0-9_]*$/)
    .default("all"),
  status: z.enum(["draft", "pending", "published", "scheduled", "private", "archived"]).optional(),
  author: z.string().min(1).max(64).optional(),
  /** First and last month (inclusive), `YYYY-MM`, matched on the creation date. */
  start: month.optional(),
  end: month.optional(),
})
export type ExportQuery = z.input<typeof exportSchema>

/** Drops null and undefined values, so stored rows fit the seed schema's optional fields. */
function compact<T extends Record<string, unknown>>(row: T): Record<string, unknown> {
  return Object.fromEntries(Object.entries(row).filter(([, value]) => value != null))
}

function nextMonth(value: string): string {
  const [year, mon] = value.split("-").map(Number) as [number, number]
  return mon === 12 ? `${year + 1}-01` : `${year}-${String(mon + 1).padStart(2, "0")}`
}

/** Orders rows so a parent precedes its children; `seed()` inserts in file order and D1 checks the key at once. */
function parentsFirst<T extends { id: string; parentId: string | null }>(rows: T[]): T[] {
  const byId = new Map(rows.map((row) => [row.id, row]))
  const out: T[] = []
  const done = new Set<string>()
  const visit = (row: T, depth: number) => {
    if (done.has(row.id)) return
    done.add(row.id)
    const parent = row.parentId ? byId.get(row.parentId) : undefined
    if (parent && depth < 100) visit(parent, depth + 1)
    out.push(row)
  }
  for (const row of rows) visit(row, 0)
  return out
}

/**
 * Export (docs/06 §10.3) in the seed JSON shape `seed()` loads: collections, taxonomies,
 * terms and entries. Trashed entries are left out. Blocks entries carry both `content` (JSON, what
 * import loads, lossless) and `contentMarkdown` (docs/07 §4.9, for Markdown tools).
 * Site settings travel as `options` for a full export; media, field groups and menus still come
 * with the formats of docs/14.
 */
export async function exportSite(ctx: ServiceContext, query: ExportQuery = {}): Promise<SeedData> {
  requireCan(ctx, "tools:export")
  const filter = parseInput(exportSchema, query)
  const db = ctx.platform.db.client
  const collectionRows = await db
    .select()
    .from(collections)
    .where(filter.content === "all" ? undefined : eq(collections.slug, filter.content))
    .orderBy(asc(collections.sortOrder), asc(collections.slug))
  const slugs = collectionRows.map((row) => row.slug)

  const where: SQL[] = [isNull(entries.deletedAt)]
  if (slugs.length > 0) where.push(inArray(entries.collection, slugs))
  if (filter.status) where.push(eq(entries.status, filter.status))
  if (filter.author) where.push(eq(entries.authorId, filter.author))
  if (filter.start) where.push(gte(entries.createdAt, `${filter.start}-01`))
  if (filter.end) where.push(lt(entries.createdAt, `${nextMonth(filter.end)}-01`))
  const entryRows =
    slugs.length === 0
      ? []
      : await db
          .select()
          .from(entries)
          .where(and(...where))
          .orderBy(asc(entries.collection), asc(entries.createdAt), asc(entries.id))
  const entryGroups = entryRows.map((row) => row.translationGroup)
  const entryTermRows =
    entryGroups.length > 0
      ? await db.select().from(entryTerms).where(inArray(entryTerms.entryGroup, entryGroups))
      : []
  const termRefRows = await db
    .select({
      slug: terms.slug,
      taxonomy: terms.taxonomy,
      locale: terms.locale,
      translationGroup: terms.translationGroup,
    })
    .from(terms)
  const termByGroup = new Map(termRefRows.map((row) => [row.translationGroup, row]))
  const slugById = new Map(entryRows.map((row) => [row.id, row.slug]))
  const collectionSlugById = new Map(collectionRows.map((row) => [row.id, row.slug]))
  const fieldRows =
    collectionRows.length === 0
      ? []
      : await db
          .select()
          .from(fields)
          .where(
            inArray(
              fields.collectionId,
              collectionRows.map((row) => row.id),
            ),
          )
          .orderBy(asc(fields.collectionId), asc(fields.sortOrder), asc(fields.slug))

  const content: SeedData["content"] = {}
  const registry = createCoreRegistry()
  /** Markdown copy of a blocks entry; skipped when the stored tree does not validate. */
  const blocksMarkdown = (value: unknown) => {
    const checked = Array.isArray(value) ? validateDocument(value, registry) : null
    return checked?.ok ? toMarkdown(checked.blocks, registry) : undefined
  }
  for (const row of parentsFirst(entryRows)) {
    const markdown = row.contentFormat === "markdown" && typeof row.content === "string"
    const item = compact({
      slug: row.slug,
      title: row.title,
      excerpt: row.excerpt,
      status: row.status,
      content: markdown ? undefined : row.content,
      contentMarkdown: markdown ? row.content : blocksMarkdown(row.content),
      data: row.data,
      publishedAt: row.publishedAt,
      scheduledAt: row.scheduledAt,
      template: row.template,
      postFormat: row.postFormat,
      locale: row.locale,
      authorId: row.authorId,
      parentSlug: row.parentId ? slugById.get(row.parentId) : undefined,
      menuOrder: row.menuOrder,
      sticky: row.sticky,
      terms: entryTermRows
        .filter((term) => term.entryGroup === row.translationGroup)
        .flatMap((term) => {
          const found = termByGroup.get(term.termGroup)
          return found ? [{ taxonomy: found.taxonomy, slug: found.slug, locale: found.locale }] : []
        }),
    })
    const list = content[row.collection] ?? []
    list.push(item as SeedData["content"][string][number])
    content[row.collection] = list
  }

  const optionRows =
    filter.content === "all"
      ? await db.select().from(options).where(like(options.key, "site:%"))
      : []
  const optionValues = Object.fromEntries(optionRows.map((row) => [row.key, row.value]))
  const menuRows =
    filter.content === "all" ? await db.select().from(menus).orderBy(asc(menus.label)) : []
  const menuIds = menuRows.map((row) => row.id)
  const itemRows =
    menuIds.length > 0
      ? await db
          .select()
          .from(menuItems)
          .where(inArray(menuItems.menuId, menuIds))
          .orderBy(asc(menuItems.sortOrder), asc(menuItems.id))
      : []
  const locationRows =
    menuIds.length > 0
      ? await db.select().from(menuLocations).where(inArray(menuLocations.menuId, menuIds))
      : []
  const strip = ({ createdAt, updatedAt, ...rest }: Record<string, unknown>) => compact(rest)
  const menuTree = (menuId: string, parentId: string | null): SeedData["menus"][number]["items"] =>
    itemRows
      .filter((row) => row.menuId === menuId && row.parentId === parentId)
      .map((row) =>
        strip({
          label: row.label,
          url: row.url,
          kind: row.kind,
          target: row.target,
          titleAttr: row.titleAttr,
          cssClasses: row.cssClasses,
          rel: row.rel,
          description: row.description,
          data: row.data,
          sortOrder: row.sortOrder,
          children: menuTree(menuId, row.id),
        }),
      ) as SeedData["menus"][number]["items"]
  const menusValue = menuRows.map((row) =>
    strip({
      name: row.name,
      label: row.label,
      locale: row.locale,
      data: row.data,
      locations: locationRows
        .filter((location) => location.menuId === row.id)
        .map((location) => location.location),
      items: menuTree(row.id, null),
    }),
  ) as SeedData["menus"]

  const fieldGroupRows =
    filter.content === "all"
      ? await db
          .select()
          .from(fieldGroups)
          .orderBy(asc(fieldGroups.menuOrder), asc(fieldGroups.title))
      : []
  const patternRows =
    filter.content === "all" ? await db.select().from(patterns).orderBy(asc(patterns.title)) : []
  const templateRows =
    filter.content === "all"
      ? await db
          .select()
          .from(themeTemplates)
          .orderBy(asc(themeTemplates.theme), asc(themeTemplates.slug))
      : []
  const templatePartRows =
    filter.content === "all"
      ? await db
          .select()
          .from(themeTemplateParts)
          .orderBy(asc(themeTemplateParts.theme), asc(themeTemplateParts.slug))
      : []

  const taxonomyRows = await db.select().from(taxonomies).orderBy(asc(taxonomies.name))
  const termRows = await db
    .select()
    .from(terms)
    .orderBy(asc(terms.taxonomy), asc(terms.sortOrder), asc(terms.slug))
  const termSlug = new Map(termRows.map((row) => [row.id, row.slug]))

  return {
    version: "1",
    collections: collectionRows.map(({ id, ...row }) => strip(row)) as SeedData["collections"],
    fields: fieldRows.map(({ id, collectionId, createdAt, updatedAt, ...row }) =>
      strip({
        ...row,
        collectionSlug: collectionId ? collectionSlugById.get(collectionId) : undefined,
      }),
    ) as SeedData["fields"],
    taxonomies: taxonomyRows.map((row) => strip(row)) as SeedData["taxonomies"],
    terms: termRows.map(({ id, parentId, translationGroup, ...row }) =>
      strip({ ...row, parentSlug: parentId ? termSlug.get(parentId) : undefined }),
    ) as SeedData["terms"],
    fieldGroups: fieldGroupRows.map(({ createdAt, updatedAt, localJsonHash, ...row }) =>
      strip(row),
    ) as SeedData["fieldGroups"],
    patterns: patternRows.map(({ id, createdAt, updatedAt, ...row }) =>
      strip(row),
    ) as SeedData["patterns"],
    templates: templateRows.map(({ id, modifiedBy, createdAt, updatedAt, ...row }) =>
      strip(row),
    ) as SeedData["templates"],
    templateParts: templatePartRows.map(({ id, modified, createdAt, updatedAt, ...row }) =>
      strip(row),
    ) as SeedData["templateParts"],
    content,
    menus: menusValue,
    options: optionValues,
  }
}
