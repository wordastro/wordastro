// Catch-all path resolver (docs/05 §7): redirects, entry permalinks, home, 404.
import {
  matchRedirect,
  orderRedirects,
  recordNotFound,
  recordRedirectHit,
  shouldLogNotFound,
} from "@wa/core"
import { type Entry, entries, options, redirects } from "@wa/db"
import type { Platform } from "@wa/platform"
import { and, eq, inArray, isNull, like, ne } from "drizzle-orm"
import type { WaEntry } from "./entry.ts"
import {
  compileRoutes,
  loadPermalinkConfig,
  matchRoute,
  type PermalinkConfig,
} from "./permalink.ts"
import { permalinkOf, presentEntry } from "./query.ts"
import { contentPlatform } from "./runtime.ts"

export type Resolved =
  | { kind: "entry"; entry: WaEntry; isPreview: boolean; canonical: string }
  | { kind: "redirect"; location: string; status: number }
  | { kind: "gone"; status: number }
  | { kind: "home" }
  | { kind: "404" }

const PREVIEW_PARAM = "_preview"

export interface ResolveRequestInfo {
  referrer?: string | null
  userAgent?: string | null
}

async function served(platform: Platform, id: string): Promise<void> {
  try {
    await recordRedirectHit(platform.db.client, id)
  } catch {
    // A hit counter must never break the redirect itself.
  }
}

function resolvedHit(hit: ReturnType<typeof matchRedirect>): Resolved | null {
  if (!hit) return null
  if (hit.status === 410 || hit.status === 451 || !hit.location) {
    return { kind: "gone", status: hit.status }
  }
  return { kind: "redirect", location: hit.location, status: hit.status }
}

async function tableRedirect(platform: Platform, path: string): Promise<Resolved | null> {
  const db = platform.db.client
  const [exact] = await db
    .select()
    .from(redirects)
    .where(
      and(eq(redirects.source, path), eq(redirects.match, "exact"), eq(redirects.enabled, true)),
    )
  if (exact) {
    await served(platform, exact.id)
    return resolvedHit(matchRedirect(exact, path))
  }
  const patterns = await db
    .select()
    .from(redirects)
    .where(and(ne(redirects.match, "exact"), eq(redirects.enabled, true)))
  for (const row of orderRedirects(patterns)) {
    const hit = matchRedirect(row, path)
    if (!hit) continue
    await served(platform, row.id)
    return resolvedHit(hit)
  }
  return null
}

/** An old slug of a live entry 301s to its current permalink (G15); chains collapse by id. */
async function slugRedirect(
  platform: Platform,
  config: PermalinkConfig,
  collection: string,
  slug: string,
): Promise<Resolved | null> {
  const db = platform.db.client
  const [hit] = await db
    .select({ target: redirects.target })
    .from(redirects)
    .where(and(eq(redirects.match, "slug"), like(redirects.source, `slug:${collection}:%:${slug}`)))
  const id = hit?.target?.startsWith("entry:") ? hit.target.slice("entry:".length) : null
  if (!id) return null
  const [row] = await db
    .select()
    .from(entries)
    .where(and(eq(entries.id, id), eq(entries.status, "published"), isNull(entries.deletedAt)))
  return row ? { kind: "redirect", location: permalinkOf(config, row), status: 301 } : null
}

/** Date tokens in the path must agree with the entry's own date. */
function datesMatch(config: PermalinkConfig, row: Entry, path: string): boolean {
  return permalinkOf(config, row).replace(/\/$/, "") === path.replace(/\/$/, "")
}

async function present(
  platform: Platform,
  config: PermalinkConfig,
  row: Entry,
  token: string | null,
) {
  const shown = await presentEntry(platform, row, token)
  if (!shown.entry) return null
  return {
    kind: "entry" as const,
    entry: shown.entry,
    isPreview: shown.isPreview,
    canonical: permalinkOf(config, row),
  }
}

export async function resolveUrl(url: URL, info: ResolveRequestInfo = {}): Promise<Resolved> {
  const platform = await contentPlatform()
  const path = url.pathname
  const token = url.searchParams.get(PREVIEW_PARAM)
  const redirect = await tableRedirect(platform, path)
  if (redirect) return redirect
  const config = await loadPermalinkConfig(platform)
  const db = platform.db.client

  if (path === "/") {
    const id = url.searchParams.get("p")
    if (!id) return { kind: "home" }
    const [row] = await db
      .select()
      .from(entries)
      .where(and(eq(entries.id, id), isNull(entries.deletedAt)))
    const found = row ? await present(platform, config, row, token) : null
    if (!found) return { kind: "404" }
    // Plain links to a live entry move to its pretty permalink, like classic blogs do.
    if (!found.isPreview && found.canonical !== "/" && !found.canonical.startsWith("/?")) {
      return { kind: "redirect", location: found.canonical, status: 301 }
    }
    return found
  }

  for (const route of compileRoutes(config.routes)) {
    const params = matchRoute(route, path)
    if (!params) continue
    const key = params.slug !== undefined ? entries.slug : entries.id
    const value = params.slug ?? params.id
    if (value === undefined) continue
    const rows = await db
      .select()
      .from(entries)
      .where(
        and(eq(entries.collection, route.collection), eq(key, value), isNull(entries.deletedAt)),
      )
    for (const row of rows) {
      if (!datesMatch(config, row, path)) continue
      const found = await present(platform, config, row, token)
      if (found) return found
    }
    if (params.slug !== undefined) {
      const moved = await slugRedirect(platform, config, route.collection, params.slug)
      if (moved) return moved
    }
  }
  try {
    const settingRows = await db
      .select({ key: options.key, value: options.value })
      .from(options)
      .where(inArray(options.key, ["site:seo_monitor_ignore", "site:seo_monitor_limit"]))
    const settings = new Map(settingRows.map((row) => [row.key, row.value]))
    const ignore =
      typeof settings.get("site:seo_monitor_ignore") === "string"
        ? (settings.get("site:seo_monitor_ignore") as string)
        : ""
    const rawLimit = Number(settings.get("site:seo_monitor_limit"))
    const limit = Number.isFinite(rawLimit) && rawLimit >= 10 ? Math.min(rawLimit, 100_000) : 1000
    if (shouldLogNotFound({ path, userAgent: info.userAgent, ignore })) {
      await recordNotFound(platform.db.client, {
        path,
        referrer: info.referrer,
        userAgent: info.userAgent,
        limit,
      })
    }
  } catch {
    // The monitor is best-effort; a failed log must not hide the 404 page.
  }
  return { kind: "404" }
}
