// Public XML sitemap (docs/11 seo): published, routable entries that are not excluded in SEO.

import { loadPermalinkConfig, permalinkOf } from "@wa/content"
import { seoOf } from "@wa/core"
import { entries } from "@wa/db"
import type { APIRoute } from "astro"
import { and, asc, eq, isNull } from "drizzle-orm"
import { getWa } from "@/lib/wa"

export const prerender = false

const escapeXml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")

export const GET: APIRoute = async ({ url }) => {
  const { platform } = await getWa()
  const db = platform.db.client
  const [config, rows] = await Promise.all([
    loadPermalinkConfig(platform),
    db
      .select()
      .from(entries)
      .where(and(eq(entries.status, "published"), isNull(entries.deletedAt)))
      .orderBy(asc(entries.updatedAt), asc(entries.id)),
  ])
  const urls = new Map<string, string>()
  urls.set("/", new Date().toISOString())
  for (const row of rows) {
    const seo = seoOf(row.data as Record<string, unknown>)
    if (seo.noindex || seo.excludeFromSitemap) continue
    const path = permalinkOf(config, row)
    if (!path || path.startsWith("/?")) continue
    const loc = new URL(path, url.origin).href
    urls.set(loc, row.updatedAt)
  }
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<?xml-stylesheet type="text/xsl" href="/sitemap.xsl"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[
    ...urls,
  ]
    .map(
      ([loc, lastmod]) =>
        `  <url><loc>${escapeXml(loc)}</loc><lastmod>${escapeXml(lastmod)}</lastmod></url>`,
    )
    .join("\n")}\n</urlset>\n`
  return new Response(body, {
    headers: {
      "content-type": "application/xml; charset=utf-8",
      "cache-control": "public, max-age=600",
    },
  })
}
