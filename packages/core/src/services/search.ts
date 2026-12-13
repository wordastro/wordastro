import { entries } from "@wa/db"
import { and, eq, inArray, isNull, type SQL, sql } from "drizzle-orm"
import { sqliteTable, text } from "drizzle-orm/sqlite-core"
import { z } from "zod"
import { parseInput, type ServiceContext } from "./context.ts"

/** The shared FTS5 index; created and kept in sync by migration `0002_search_fts`. */
const waFts = sqliteTable("wa_fts", {
  entryId: text("entry_id").notNull(),
  collection: text("collection").notNull(),
  locale: text("locale").notNull(),
  title: text("title"),
  body: text("body"),
})

export const searchInputSchema = z.object({
  q: z.string().max(200).default(""),
  collection: z.string().min(1).max(64).optional(),
  collections: z.array(z.string().min(1).max(64)).max(50).optional(),
  locale: z.string().min(2).max(35).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(10),
})

export type SearchInput = z.input<typeof searchInputSchema>

export interface SearchResult {
  id: string
  collection: string
  slug: string
  locale: string
  title: string | null
  /** Body snippet with only `<mark>` tags left unescaped. */
  snippet: string
}

/** Dotted and dotless i fold to plain i, matching the trigger-side replacement. */
const foldTurkish = (value: string) => value.replace(/[\u0130\u0131]/g, "i")

/** Words only, so user text never reaches MATCH raw; the last word becomes a prefix. */
export function tokenizeSearchQuery(query: string): string[] {
  return foldTurkish(query).match(/[\p{L}\p{N}]+/gu) ?? []
}

function matchExpression(tokens: string[]): string {
  return tokens
    .map((token, index) => (index === tokens.length - 1 ? `"${token}"*` : `"${token}"`))
    .join(" ")
}

/**
 * `entries.id IN (FTS matches)` for admin lists, where every status is searchable;
 * null when the query has no words.
 */
export function ftsEntryFilter(query: string): SQL | null {
  const tokens = tokenizeSearchQuery(query)
  if (tokens.length === 0) return null
  return inArray(
    entries.id,
    sql`(select ${waFts.entryId} from wa_fts where wa_fts match ${matchExpression(tokens)})`,
  )
}

const HTML_ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
}

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => HTML_ENTITIES[char] ?? char)

/** Escapes the snippet text, then restores the control-character match markers. */
function renderSnippet(value: string): string {
  return escapeHtml(value).split("\u0001").join("<mark>").split("\u0002").join("</mark>")
}

/**
 * Published, public entries matching the query (docs/13 §3 `search`).
 * An empty or symbol-only query returns no rows without touching the database.
 */
export async function searchEntries(
  ctx: ServiceContext,
  input: SearchInput = {},
): Promise<SearchResult[]> {
  const query = parseInput(searchInputSchema, input)
  const tokens = tokenizeSearchQuery(query.q)
  if (tokens.length === 0) return []
  const collections = query.collections?.length
    ? query.collections
    : query.collection
      ? [query.collection]
      : []
  const rows = await ctx.platform.db.client
    .select({
      id: entries.id,
      collection: entries.collection,
      slug: entries.slug,
      locale: entries.locale,
      title: entries.title,
      snippet: sql<string>`snippet(wa_fts, 4, char(1), char(2), '…', 12)`.as("snippet"),
    })
    .from(waFts)
    .innerJoin(entries, eq(entries.id, waFts.entryId))
    .where(
      and(
        sql`wa_fts match ${matchExpression(tokens)}`,
        eq(entries.status, "published"),
        isNull(entries.deletedAt),
        isNull(entries.password),
        collections.length > 0 ? inArray(entries.collection, collections) : undefined,
        query.locale ? eq(entries.locale, query.locale) : undefined,
      ),
    )
    .orderBy(sql`bm25(wa_fts)`)
    .limit(query.limit)
  return rows.map((row) => ({
    id: row.id,
    collection: row.collection,
    slug: row.slug,
    locale: row.locale,
    title: row.title,
    snippet: renderSnippet(row.snippet ?? ""),
  }))
}
