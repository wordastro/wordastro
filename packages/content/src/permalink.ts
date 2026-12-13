// Permalinks (docs/05 §7, docs/06 §11.6): structure from options, per-collection `url_pattern`.
import { collections, type Entry, options } from "@wa/db"
import type { Platform } from "@wa/platform"
import { and, eq, inArray } from "drizzle-orm"

/** Post name, the structure a fresh site starts with. */
export const DEFAULT_STRUCTURE = "/%postname%/"

const WP_TAGS: Record<string, string> = {
  postname: "slug",
  year: "year",
  monthnum: "month",
  day: "day",
  hour: "hour",
  minute: "minute",
  second: "second",
  post_id: "id",
  category: "category",
  author: "author",
}

const TOKEN_REGEX: Record<string, string> = {
  slug: "[a-z0-9]+(?:-[a-z0-9]+)*",
  year: "\\d{4}",
  month: "\\d{2}",
  day: "\\d{2}",
  hour: "\\d{2}",
  minute: "\\d{2}",
  second: "\\d{2}",
  id: "[0-9A-Za-z]+",
  category: "[^/]+",
  author: "[^/]+",
}

export interface CollectionRoute {
  collection: string
  /** `/blog/{slug}` style; `null` means plain links (`/?p=<id>`). */
  pattern: string | null
}

export interface PermalinkConfig {
  trailingSlash: boolean
  routes: CollectionRoute[]
}

export interface CompiledRoute extends CollectionRoute {
  regex: RegExp
  tokens: string[]
}

/** `%postname%` style tags to `{slug}` placeholders; an empty structure is plain links. */
export function structureToPattern(structure: string): string | null {
  if (!structure.trim()) return null
  return structure.replace(/%([a-z_]+)%/g, (tag, name: string) =>
    WP_TAGS[name] ? `{${WP_TAGS[name]}}` : tag,
  )
}

/** Built-in defaults: posts follow the site structure, pages sit at the root. */
export function defaultPattern(collection: string, structure: string): string | null {
  if (collection === "post" || collection === "posts") return structureToPattern(structure)
  if (collection === "page" || collection === "pages") return "/{slug}"
  return `/${collection}/{slug}`
}

export async function loadPermalinkConfig(platform: Platform): Promise<PermalinkConfig> {
  const db = platform.db.client
  const keys = ["site:permalink_structure", "site:trailing_slash"]
  const rows = await db.select().from(options).where(inArray(options.key, keys))
  const value = (key: string) => rows.find((row) => row.key === key)?.value
  const rawStructure = value("site:permalink_structure")
  const structure = typeof rawStructure === "string" ? rawStructure : DEFAULT_STRUCTURE
  const slash = value("site:trailing_slash")
  const routable = await db
    .select({ slug: collections.slug, urlPattern: collections.urlPattern })
    .from(collections)
    .where(and(eq(collections.active, true), eq(collections.routable, true)))
  return {
    // The setting wins; otherwise the structure decides, like classic blogs do.
    trailingSlash: slash === "always" || (slash !== "never" && structure.endsWith("/")),
    routes: routable.map((row) => ({
      collection: row.slug,
      pattern: row.urlPattern ?? defaultPattern(row.slug, structure),
    })),
  }
}

const pad = (value: number) => String(value).padStart(2, "0")

type LinkRow = Pick<Entry, "id" | "slug" | "publishedAt" | "createdAt">

/** Fills a pattern from an entry; dates come from `published_at`, else `created_at` (UTC). */
export function buildPermalink(pattern: string | null, row: LinkRow, trailingSlash: boolean) {
  if (pattern === null) return `/?p=${encodeURIComponent(row.id)}`
  const date = new Date(row.publishedAt ?? row.createdAt)
  const values: Record<string, string> = {
    slug: row.slug,
    id: row.id,
    year: String(date.getUTCFullYear()),
    month: pad(date.getUTCMonth() + 1),
    day: pad(date.getUTCDate()),
    hour: pad(date.getUTCHours()),
    minute: pad(date.getUTCMinutes()),
    second: pad(date.getUTCSeconds()),
    // shortcut: terms and author slugs are not joined yet; fixed values until taxonomy routing lands.
    category: "uncategorized",
    author: "author",
  }
  const path = pattern.replace(/\{([a-z]+)\}/g, (token, name: string) => values[name] ?? token)
  const clean = `/${path.split("/").filter(Boolean).join("/")}`
  return trailingSlash && clean !== "/" ? `${clean}/` : clean
}

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/** Compiles routes to regexes, the longest literal part first (docs/05 §7 step 2). */
export function compileRoutes(routes: CollectionRoute[]): CompiledRoute[] {
  const compiled: CompiledRoute[] = []
  for (const route of routes) {
    if (route.pattern === null) continue
    const tokens: string[] = []
    const parts = route.pattern.split("/").filter(Boolean)
    const source = parts
      .map((part) =>
        part
          .split(/(\{[a-z]+\})/)
          .map((piece) => {
            const name = /^\{([a-z]+)\}$/.exec(piece)?.[1]
            if (!name || !TOKEN_REGEX[name]) return escapeRegex(piece)
            tokens.push(name)
            return `(${TOKEN_REGEX[name]})`
          })
          .join(""),
      )
      .join("/")
    compiled.push({ ...route, tokens, regex: new RegExp(`^/${source}/?$`) })
  }
  const literal = (route: CompiledRoute) => (route.pattern ?? "").replace(/\{[a-z]+\}/g, "").length
  return compiled.sort((a, b) => literal(b) - literal(a))
}

/** Token values of the first route that matches `path`, or `null`. */
export function matchRoute(route: CompiledRoute, path: string): Record<string, string> | null {
  const found = route.regex.exec(path)
  if (!found) return null
  return Object.fromEntries(route.tokens.map((name, index) => [name, found[index + 1] ?? ""]))
}
