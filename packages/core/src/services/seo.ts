// Per-entry SEO metadata (docs/11 seo): stored under `entries.data.seo`, validated with the
// entry payload and rendered as title/description/canonical/open graph/robots tags by the site.
import { z } from "zod"

const safeUrl = (value: string) =>
  value === "" || /^\/(?!\/)/.test(value) || /^https?:\/\//i.test(value)

export const entrySeoSchema = z.object({
  focusKeyphrase: z.string().trim().max(200).optional(),
  title: z.string().trim().max(200).optional(),
  description: z.string().trim().max(500).optional(),
  canonical: z.string().trim().max(2000).refine(safeUrl, "must be a URL or site path").optional(),
  noindex: z.boolean().optional(),
  nofollow: z.boolean().optional(),
  noarchive: z.boolean().optional(),
  nosnippet: z.boolean().optional(),
  noimageindex: z.boolean().optional(),
  maxImagePreview: z.enum(["none", "standard", "large"]).optional(),
  maxSnippet: z.number().int().min(-1).max(1000).optional(),
  ogTitle: z.string().trim().max(200).optional(),
  ogDescription: z.string().trim().max(500).optional(),
  ogImage: z.string().trim().max(2000).refine(safeUrl, "must be a URL or site path").optional(),
  excludeFromSitemap: z.boolean().optional(),
  schemaType: z
    .enum(["Article", "BlogPosting", "NewsArticle", "WebPage", "FAQPage", "None"])
    .optional(),
})

export type EntrySeo = z.infer<typeof entrySeoSchema>

/** Reads `data.seo`; unknown or malformed values are ignored. */
export function seoOf(data: Record<string, unknown> | null | undefined): EntrySeo {
  const raw = data?.seo
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {}
  const parsed = entrySeoSchema.safeParse(raw)
  return parsed.success ? parsed.data : {}
}

/** Returns a message for invalid `data.seo`, or null when it is acceptable. */
export function validateEntrySeo(value: unknown): string | null {
  if (value === null || value === undefined) return null
  if (typeof value !== "object" || Array.isArray(value)) return "must be an object"
  const parsed = entrySeoSchema.safeParse(value)
  if (parsed.success) return null
  const issue = parsed.error.issues[0]
  return issue ? `${issue.path.join(".") || "seo"}: ${issue.message}` : "is invalid"
}

export interface SeoTitleValues {
  title?: string | null
  siteName: string
  separator?: string
  excerpt?: string | null
}

/** Expands SEO title variables such as `%title%`, `%sitename%`, `%sep%` and `%currentyear%`. */
export function applySeoTitle(template: string, values: SeoTitleValues): string {
  const separator = values.separator ?? " - "
  const date = new Date().getFullYear().toString()
  const replaced = template
    .replaceAll("%title%", values.title ?? "")
    .replaceAll("%sitename%", values.siteName)
    .replaceAll("%sep%", separator)
    .replaceAll("%excerpt%", values.excerpt ?? "")
    .replaceAll("%currentyear%", date)
    .replace(/\s+/g, " ")
    .trim()
  return replaced || values.title || values.siteName
}

/** robots meta content from SEO flags (null when neither applies). */
export function seoRobots(seo: EntrySeo): string | null {
  const parts: string[] = []
  if (seo.noindex) parts.push("noindex")
  if (seo.nofollow) parts.push("nofollow")
  if (seo.noarchive) parts.push("noarchive")
  if (seo.nosnippet) parts.push("nosnippet")
  if (seo.noimageindex) parts.push("noimageindex")
  if (seo.maxSnippet !== undefined) parts.push(`max-snippet:${seo.maxSnippet}`)
  if (seo.maxImagePreview) parts.push(`max-image-preview:${seo.maxImagePreview}`)
  return parts.length ? parts.join(", ") : null
}
