// RSS 2.0 feed (docs/05, docs/11 seo): published posts in reverse publication order, limited by
// Reading → "Syndication feeds show the most recent". Entries without a routable permalink are left out.

import {
  getSiteSettings,
  loadPermalinkConfig,
  type PermalinkConfig,
  permalinkOf,
} from "@wa/content"
import { contentAsText, seoOf } from "@wa/core"
import type { Entry } from "@wa/db"
import { entries } from "@wa/db"
import type { APIRoute } from "astro"
import { and, desc, eq, isNull } from "drizzle-orm"
import { getWa } from "@/lib/wa"

export const prerender = false

const escapeXml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;")

const absolute = (path: string, origin: string) => {
  try {
    return new URL(path, origin).href
  } catch {
    return path
  }
}

const rssDate = (iso: string | null | undefined) => {
  if (!iso) return new Date().toUTCString()
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? new Date().toUTCString() : date.toUTCString()
}

function itemXml(row: Entry, config: PermalinkConfig, origin: string, useExcerpt: boolean) {
  const seo = seoOf(row.data as Record<string, unknown>)
  if (seo.noindex) return ""
  const path = permalinkOf(config, row)
  if (!path || path.startsWith("/?")) return ""
  const url = absolute(path, origin)
  const description = useExcerpt
    ? (row.excerpt ?? "")
    : (row.excerpt ?? contentAsText(row.content, row.contentFormat))
  return [
    "    <item>",
    `      <title>${escapeXml(row.title ?? "Untitled")}</title>`,
    `      <link>${escapeXml(url)}</link>`,
    `      <guid isPermaLink="true">${escapeXml(url)}</guid>`,
    `      <pubDate>${rssDate(row.publishedAt ?? row.createdAt)}</pubDate>`,
    ...(description ? [`      <description>${escapeXml(description)}</description>`] : []),
    "    </item>",
  ].join("\n")
}

export const GET: APIRoute = async ({ url }) => {
  const [{ platform }, settings] = await Promise.all([getWa(), getSiteSettings()])
  const db = platform.db.client
  const limitValue = Number(settings.posts_per_rss)
  const limit = Number.isFinite(limitValue) && limitValue > 0 ? Math.min(limitValue, 100) : 10
  const [config, rows] = await Promise.all([
    loadPermalinkConfig(platform),
    db
      .select()
      .from(entries)
      .where(and(eq(entries.status, "published"), isNull(entries.deletedAt)))
      .orderBy(desc(entries.publishedAt), desc(entries.createdAt))
      .limit(limit),
  ])
  const siteName =
    typeof settings.blogname === "string" && settings.blogname ? settings.blogname : "WordAstro"
  const tagline =
    typeof settings.blogdescription === "string" ? settings.blogdescription.trim() : ""
  const useExcerpt = settings.rss_use_excerpt !== "full"
  const items = rows.map((row) => itemXml(row, config, url.origin, useExcerpt)).filter(Boolean)
  const newest = rows[0]?.updatedAt
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(siteName)}</title>
    <link>${escapeXml(url.origin)}</link>
    <atom:link href="${escapeXml(absolute("/feed.xml", url.origin))}" rel="self" type="application/rss+xml" />
    <description>${escapeXml(tagline || siteName)}</description>
    <language>${escapeXml(typeof settings.locale === "string" ? settings.locale : "en")}</language>
    <lastBuildDate>${rssDate(newest)}</lastBuildDate>
${items.join("\n")}
  </channel>
</rss>
`
  return new Response(body, {
    headers: {
      "content-type": "application/rss+xml; charset=utf-8",
      "cache-control": "public, max-age=600",
    },
  })
}
