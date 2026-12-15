// Machine-readable site summary for language models (docs/11 seo §11): site identity plus the
// published entries, their absolute URLs and descriptions.

import { getSiteSettings, loadPermalinkConfig, permalinkOf } from "@wa/content"
import { seoOf } from "@wa/core"
import { entries } from "@wa/db"
import type { APIRoute } from "astro"
import { and, asc, eq, isNull } from "drizzle-orm"
import { getWa } from "@/lib/wa"

export const prerender = false

const absolute = (path: string, origin: string) => {
  try {
    return new URL(path, origin).href
  } catch {
    return path
  }
}

export const GET: APIRoute = async ({ url }) => {
  const [{ platform }, settings] = await Promise.all([getWa(), getSiteSettings()])
  const db = platform.db.client
  const [config, rows] = await Promise.all([
    loadPermalinkConfig(platform),
    db
      .select()
      .from(entries)
      .where(and(eq(entries.status, "published"), isNull(entries.deletedAt)))
      .orderBy(asc(entries.updatedAt), asc(entries.id)),
  ])
  const siteName =
    typeof settings.blogname === "string" && settings.blogname ? settings.blogname : "WordAstro"
  const tagline =
    typeof settings.blogdescription === "string" ? settings.blogdescription.trim() : ""
  const lines = [`# ${siteName}`, ""]
  if (tagline) lines.push(`> ${tagline}`, "")
  const links: string[] = []
  for (const row of rows) {
    const seo = seoOf(row.data as Record<string, unknown>)
    if (seo.noindex) continue
    const path = permalinkOf(config, row)
    if (!path || path.startsWith("/?")) continue
    const title = row.title?.trim() || row.slug
    const summary = seo.description || row.excerpt?.trim() || ""
    links.push(`- [${title}](${absolute(path, url.origin)})${summary ? `: ${summary}` : ""}`)
  }
  lines.push("## Pages", "", ...(links.length ? links : ["- (No published pages yet)"]), "")
  return new Response(lines.join("\n"), {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "public, max-age=600",
    },
  })
}
