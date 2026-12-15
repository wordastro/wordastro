// Server-side loader and form handler for Appearance → Patterns.
import {
  createPattern,
  deletePattern,
  duplicatePattern,
  listPatterns,
  type PatternView,
  ServiceError,
  updatePattern,
} from "@wa/core"
import type { AstroGlobal } from "astro"
import type { AdminContext } from "@/lib/admin"
import { PARTS_FILTERS, type PatternQuery } from "./helpers"
import { themeParts } from "./theme-parts"
import { themePatterns } from "./theme-patterns"

export interface PatternsNotice {
  kind: "success" | "error"
  message: string
}

export interface PatternsScreen {
  notice: PatternsNotice | null
  query: PatternQuery
  partsFilters: typeof PARTS_FILTERS
  themeParts: typeof themeParts
  allPatternsCount: number
  patternsCount: number
  categories: [string, number][]
  syncedCount: number
  filtered: PatternView[]
  heading: string
  description: string
}

async function handlePost(admin: AdminContext, request: Request): Promise<PatternsNotice | null> {
  if (request.method !== "POST") return null
  const { t } = admin.i18n
  const form = await request.formData()
  const id = String(form.get("id") ?? "")
  const action = String(form.get("do") ?? "")
  try {
    if (action === "delete" && id) {
      await deletePattern(admin.ctx, id)
      return { kind: "success", message: t("Pattern deleted.") }
    }
    if (action === "duplicate" && id) {
      const copy = await duplicatePattern(admin.ctx, id)
      return {
        kind: "success",
        message: t("Pattern duplicated as {title}.", { title: copy.title }),
      }
    }
    if (action === "duplicate-theme") {
      const title = String(form.get("title") ?? "").trim() || t("Pattern")
      const categoryValue = String(form.get("category") ?? "").trim()
      let content: unknown = null
      try {
        content = JSON.parse(String(form.get("content") ?? "[]"))
      } catch {
        content = null
      }
      if (!Array.isArray(content))
        throw new ServiceError(422, "VALIDATION_ERROR", t("Invalid pattern content."))
      const copy = await createPattern(admin.ctx, {
        title: `${title} copy`,
        content,
        synced: false,
        ...(categoryValue ? { categories: [categoryValue] } : {}),
      })
      return {
        kind: "success",
        message: t("Pattern duplicated as {title}.", { title: copy.title }),
      }
    }
    if (action === "toggle" && id) {
      await updatePattern(admin.ctx, id, { synced: form.get("synced") === "1" })
      return { kind: "success", message: t("Pattern updated.") }
    }
  } catch (error) {
    if (!(error instanceof ServiceError)) throw error
    return { kind: "error", message: error.message }
  }
  return null
}

export async function loadPatternsScreen(
  Astro: AstroGlobal,
  admin: AdminContext,
): Promise<PatternsScreen> {
  const { t } = admin.i18n
  const notice = await handlePost(admin, Astro.request)
  if (Astro.request.method === "POST" && Astro.response.status === 200) {
    // validation errors set the status through ServiceError handling below; default status code 422
    if (notice?.kind === "error") Astro.response.status = 422
  }
  const storedPatterns = await listPatterns(admin.ctx).catch(() => [])
  const allPatterns: PatternView[] = [...themePatterns, ...storedPatterns]
  const search = (Astro.url.searchParams.get("s") ?? "").trim()
  const category = Astro.url.searchParams.get("cat") ?? ""
  const sync = Astro.url.searchParams.get("sync") ?? ""
  const rawParts = Astro.url.searchParams.get("parts")
  const isParts = rawParts !== null
  const partsFilter = PARTS_FILTERS.some((item) => item.id === rawParts)
    ? (rawParts ?? "all")
    : "all"
  const query: PatternQuery = { search, category, sync, rawParts, isParts, partsFilter }
  const patterns: PatternView[] = isParts
    ? themeParts.filter((part) => partsFilter === "all" || part.area === partsFilter)
    : allPatterns
  const categoryCounts = new Map<string, number>()
  for (const pattern of allPatterns) {
    for (const value of pattern.categories) {
      categoryCounts.set(value, (categoryCounts.get(value) ?? 0) + 1)
    }
  }
  const categories = [...categoryCounts.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  const syncedCount = allPatterns.filter((pattern) => pattern.synced).length
  const term = search.toLowerCase()
  const filtered = patterns.filter((pattern) => {
    if (
      term &&
      !`${pattern.title} ${pattern.description ?? ""} ${pattern.keywords.join(" ")}`
        .toLowerCase()
        .includes(term)
    ) {
      return false
    }
    if (!isParts && category && !pattern.categories.includes(category)) return false
    if (!isParts && sync === "synced" && !pattern.synced) return false
    if (!isParts && sync === "unsynced" && pattern.synced) return false
    return true
  })
  const partsLabel =
    PARTS_FILTERS.find((item) => item.id === partsFilter)?.label ?? "All template parts"
  const heading = isParts
    ? partsFilter === "all"
      ? t("All Template Parts")
      : t(partsLabel)
    : category ||
      (sync === "synced" ? t("Synced") : sync === "unsynced" ? t("Not synced") : t("All patterns"))
  const CATEGORY_DESCRIPTIONS: Record<string, () => string> = {
    About: () => t("A collection of patterns for building an about section."),
    Banners: () => t("Bold sections designed to showcase key content."),
    "Call to action": () => t("Prompt visitors to take action with a call to action section."),
    Contact: () => t("Patterns for contact details and ways to get in touch."),
    Featured: () => t("Highlight featured content with these patterns."),
    Footers: () => t("Patterns for site footers."),
    Header: () => t("Patterns for site headers."),
    Footer: () => t("Patterns for site footers."),
    General: () => t("General purpose patterns for any page."),
  }
  const description = isParts
    ? t("Includes every template part defined for any area.")
    : category
      ? (CATEGORY_DESCRIPTIONS[category]?.() ?? t("Patterns in this category."))
      : t("A list of all patterns from all sources.")
  return {
    notice,
    query,
    partsFilters: PARTS_FILTERS,
    themeParts,
    allPatternsCount: allPatterns.length,
    patternsCount: patterns.length,
    categories,
    syncedCount,
    filtered,
    heading,
    description,
  }
}
