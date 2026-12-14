// Theme query helpers (docs/05 §3); errors come back as `{ error }`, never thrown.
import { type Entry, entries, options } from "@wa/db"
import type { Platform } from "@wa/platform"
import { and, asc, desc, eq, gt, inArray, isNull, like, lt, or, type SQL, sql } from "drizzle-orm"
import { type CacheHint, previewUnlocks, toLiveEntry, type WaEntry, withDraft } from "./entry.ts"
import { buildPermalink, loadPermalinkConfig, type PermalinkConfig } from "./permalink.ts"
import { contentPlatform, withRendered } from "./runtime.ts"

export interface CollectionQuery {
  where?: Record<string, string | number | boolean | (string | number)[]>
  status?: string
  locale?: string
  /** First key is the page key, the id breaks ties; `created_at desc` by default. */
  orderBy?: Record<string, "asc" | "desc">
  limit?: number
  cursor?: string
  offset?: number
}

export interface CollectionResult {
  entries: WaEntry[]
  error?: Error
  cacheHint: CacheHint
  nextCursor: string | null
  hasMore: boolean
}

export interface EntryQuery {
  locale?: string
  /** `_preview` token from the URL; unlocks this one entry when valid. */
  preview?: string | null
}

export interface EntryResult {
  entry?: WaEntry
  error?: Error
  isPreview: boolean
  fallbackLocale?: string
  cacheHint: CacheHint
}

const ORDER_COLUMNS = {
  published_at: [entries.publishedAt, "publishedAt"],
  created_at: [entries.createdAt, "createdAt"],
  updated_at: [entries.updatedAt, "updatedAt"],
  title: [entries.title, "title"],
  slug: [entries.slug, "slug"],
  menu_order: [entries.menuOrder, "menuOrder"],
} as const
const WHERE_COLUMNS = {
  slug: entries.slug,
  id: entries.id,
  authorId: entries.authorId,
  author_id: entries.authorId,
  sticky: entries.sticky,
  postFormat: entries.postFormat,
  parentId: entries.parentId,
  template: entries.template,
}

const toBase64Url = (text: string) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(text)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
const fromBase64Url = (text: string) =>
  new TextDecoder().decode(
    Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)),
  )

export function permalinkOf(config: PermalinkConfig, row: Entry): string {
  const route = config.routes.find((item) => item.collection === row.collection)
  return buildPermalink(route?.pattern ?? null, row, config.trailingSlash)
}

const fail = (error: unknown, type: string): CollectionResult => ({
  entries: [],
  error: error instanceof Error ? error : new Error(String(error)),
  cacheHint: { tags: [`wa:collection:${type}`] },
  nextCursor: null,
  hasMore: false,
})

function whereFilter(key: string, value: NonNullable<CollectionQuery["where"]>[string]): SQL {
  let column: SQL
  if (key in WHERE_COLUMNS) column = sql`${WHERE_COLUMNS[key as keyof typeof WHERE_COLUMNS]}`
  else if (/^[A-Za-z0-9_]{1,64}$/.test(key))
    column = sql`json_extract(${entries.data}, ${`$.${key}`})`
  else throw new Error(`Invalid where field: ${key}`)
  if (Array.isArray(value)) return inArray(column, value)
  // SQLite stores booleans as 0/1, and D1 refuses boolean parameters.
  return eq(column, typeof value === "boolean" ? Number(value) : value)
}

export async function getWaCollection(
  type: string,
  query: CollectionQuery = {},
): Promise<CollectionResult> {
  try {
    if (query.cursor && query.offset) throw new Error("cursor and offset cannot be combined")
    const platform = await contentPlatform()
    const limit = Math.min(Math.max(Math.trunc(query.limit ?? 20), 1), 100)
    const [orderKey, direction] = Object.entries(query.orderBy ?? { created_at: "desc" })[0] ?? []
    const order = ORDER_COLUMNS[orderKey as keyof typeof ORDER_COLUMNS]
    if (!order) throw new Error(`Invalid orderBy field: ${orderKey}`)
    const sortKey = sql`coalesce(${order[0]}, '')`
    const sort = direction === "asc" ? asc : desc
    const filters: (SQL | undefined)[] = [
      eq(entries.collection, type),
      eq(entries.status, query.status ?? "published"),
      isNull(entries.deletedAt),
      query.locale ? eq(entries.locale, query.locale) : undefined,
      ...Object.entries(query.where ?? {}).map(([key, value]) => whereFilter(key, value)),
    ]
    if (query.cursor) {
      const [value, id] = JSON.parse(fromBase64Url(query.cursor)) as [string | number, string]
      const past = direction === "asc" ? gt : lt
      filters.push(or(past(sortKey, value), and(eq(sortKey, value), past(entries.id, id))))
    }
    const rows = await platform.db.client
      .select()
      .from(entries)
      .where(and(...filters))
      .orderBy(sort(sortKey), sort(entries.id))
      .limit(limit + 1)
      .offset(query.offset ?? 0)
    const page = rows.slice(0, limit)
    const last = page.at(-1)
    const hasMore = rows.length > limit && last !== undefined
    const config = await loadPermalinkConfig(platform)
    return {
      entries: await Promise.all(
        page.map((row) => withRendered(toLiveEntry(row, permalinkOf(config, row)))),
      ),
      cacheHint: { tags: [`wa:collection:${type}`] },
      nextCursor: hasMore ? toBase64Url(JSON.stringify([last[order[1]] ?? "", last.id])) : null,
      hasMore,
    }
  } catch (error) {
    return fail(error, type)
  }
}

/** One entry by slug or id; drafts only with a valid preview token for that entry. */
export async function getWaEntry(
  type: string,
  slugOrId: string,
  query: EntryQuery = {},
): Promise<EntryResult> {
  const cacheHint = { tags: [`wa:collection:${type}`] }
  try {
    const platform = await contentPlatform()
    const rows = await platform.db.client
      .select()
      .from(entries)
      .where(
        and(
          eq(entries.collection, type),
          or(eq(entries.slug, slugOrId), eq(entries.id, slugOrId)),
          isNull(entries.deletedAt),
          query.locale ? eq(entries.locale, query.locale) : undefined,
        ),
      )
    const row = rows.find((item) => item.slug === slugOrId) ?? rows[0]
    if (!row) return { isPreview: false, cacheHint }
    return await presentEntry(platform, row, query.preview)
  } catch (error) {
    return {
      error: error instanceof Error ? error : new Error(String(error)),
      isPreview: false,
      cacheHint,
    }
  }
}

/** A public entry by DB id, without preview: drafts, private and trashed entries give null. */
export async function getPublishedEntry(id: string): Promise<WaEntry | null> {
  const platform = await contentPlatform()
  const [row] = await platform.db.client
    .select()
    .from(entries)
    .where(and(eq(entries.id, id), isNull(entries.deletedAt)))
  return row ? ((await presentEntry(platform, row, null)).entry ?? null) : null
}

/** Applies the publication and preview rules to a loaded row. */
export async function presentEntry(
  platform: Platform,
  row: Entry,
  token: string | null | undefined,
): Promise<EntryResult> {
  const isPreview = await previewUnlocks(platform, token, row)
  if (row.status !== "published" && !isPreview) {
    return { isPreview: false, cacheHint: { tags: [`wa:collection:${row.collection}`] } }
  }
  const shown = isPreview ? await withDraft(platform, row) : row
  const entry = await withRendered(
    toLiveEntry(shown, permalinkOf(await loadPermalinkConfig(platform), row)),
  )
  return { entry, isPreview, cacheHint: entry.cacheHint }
}

/** `site:*` settings without the prefix (docs/05 §3). */
export async function getSiteSettings(): Promise<Record<string, unknown>> {
  const platform = await contentPlatform()
  const rows = await platform.db.client.select().from(options).where(like(options.key, "site:%"))
  return Object.fromEntries(rows.map((row) => [row.key.slice("site:".length), row.value]))
}

export function decodeSlug(param: string | undefined): string {
  try {
    return decodeURIComponent(param ?? "").replace(/^\/+|\/+$/g, "")
  } catch {
    return ""
  }
}

/** Keeps relative, http(s), mailto and tel links; anything else becomes `#`. */
export function sanitizeHref(url: string | null | undefined): string {
  const value = (url ?? "").trim()
  if (/^(?:https?:|mailto:|tel:)/i.test(value)) return value
  return /^(?:[/?#.]|[^:]*$)/.test(value) && !value.startsWith("//") ? value : "#"
}
