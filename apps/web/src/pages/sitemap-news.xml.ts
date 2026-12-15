// Google News sitemap (docs/11 seo §8): articles published in the last 48 hours.

import { getSiteSettings, loadPermalinkConfig, permalinkOf } from "@wa/content"
import { seoOf } from "@wa/core"
import { entries } from "@wa/db"
import type { APIRoute } from "astro"
import { and, desc, eq, gte, isNull } from "drizzle-orm"
import { getWa } from "@/lib/wa"

export const prerender = false

const escapeXml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;")

export const GET: APIRoute = async ({ url }) => {
  const [{ platform }, settings] = await Promise.all([getWa(), getSiteSettings()])
  const db = platform.db.client
  const cutoff = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString()
  const [config, rows] = await Promise.all([
    loadPermalinkConfig(platform),
    db
      .select()
      .from(entries)
      .where(
        and(
          eq(entries.status, "published"),
          isNull(entries.deletedAt),
          gte(entries.publishedAt, cutoff),
        ),
      )
      .orderBy(desc(entries.publishedAt), desc(entries.createdAt))
      .limit(1000),
  ])
  const siteName =
    typeof settings.blogname === "string" && settings.blogname ? settings.blogname : "WordAstro"
  const language =
    typeof settings.locale === "string" && settings.locale ? settings.locale.slice(0, 2) : "en"
  const items: string[] = []
  for (const row of rows) {
    const seo = seoOf(row.data as Record<string, unknown>)
    if (seo.noindex || seo.excludeFromSitemap) continue
    const path = permalinkOf(config, row)
    if (!path || path.startsWith("/?")) continue
    const loc = new URL(path, url.origin).href
    items.push(
      [
        "  <url>",
        `    <loc>${escapeXml(loc)}</loc>`,
        "    <news:news>",
        "      <news:publication>",
        `        <news:name>${escapeXml(siteName)}</news:name>`,
        `        <news:language>${escapeXml(language)}</news:language>`,
        "      </news:publication>",
        `      <news:publication_date>${escapeXml(row.publishedAt ?? row.createdAt)}</news:publication_date>`,
        `      <news:title>${escapeXml(row.title ?? "Untitled")}</news:title>`,
        "    </news:news>",
        "  </url>",
      ].join("\n"),
    )
  }
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${items.join("\n")}
</urlset>
`
  return new Response(body, {
    headers: {
      "content-type": "application/xml; charset=utf-8",
      "cache-control": "public, max-age=600",
    },
  })
}
