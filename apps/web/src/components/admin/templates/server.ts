// Server-side loader and form handler for Appearance → Templates.
import { SITE_THEME } from "@wa/core"
import { entries, nowIso, themeTemplates, ulid } from "@wa/db"
import { msg } from "@wa/i18n"
import type { AstroGlobal } from "astro"
import { and, eq, isNull } from "drizzle-orm"
import type { AdminContext } from "@/lib/admin"
import { DEFAULT_TEMPLATES } from "./data"

export interface TemplatesNotice {
  kind: "success" | "error"
  message: string
}

export interface TemplateCardView {
  slug: string
  title: string
  description: string
  source: string
  edited: boolean
}

export interface TemplatesScreen {
  notice: TemplatesNotice | null
  resetNotice: boolean
  templateError: string
  templates: TemplateCardView[]
  search: string
  pageRows: { id: string; title: string | null; slug: string; status: string }[]
}

export async function loadTemplatesScreen(
  Astro: AstroGlobal,
  admin: AdminContext,
): Promise<TemplatesScreen | Response> {
  const { ctx } = admin
  let notice: TemplatesNotice | null = null
  let templateError = ""

  if (Astro.request.method === "POST") {
    const form = await Astro.request.formData()
    if (form.get("do") === "delete-template") {
      const slug = String(form.get("slug") ?? "")
      if (slug) {
        await ctx.platform.db.client
          .delete(themeTemplates)
          .where(
            and(
              eq(themeTemplates.theme, SITE_THEME),
              eq(themeTemplates.slug, slug),
              eq(themeTemplates.source, "user"),
            ),
          )
      }
      return Astro.redirect("/wa-admin/appearance/templates", 303)
    }
    const name = String(form.get("name") ?? "")
      .trim()
      .slice(0, 200)
    if (!name) {
      templateError = msg("Enter a template name.")
      Astro.response.status = 422
    } else {
      const base =
        name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "") || "custom-template"
      const existing = await ctx.platform.db.client
        .select({ slug: themeTemplates.slug })
        .from(themeTemplates)
        .where(eq(themeTemplates.theme, SITE_THEME))
        .catch(() => [])
      const used = new Set(existing.map((row) => row.slug))
      let slug = base
      for (let index = 2; used.has(slug); index += 1) slug = `${base}-${index}`
      const now = nowIso()
      await ctx.platform.db.client.insert(themeTemplates).values({
        id: ulid(),
        theme: SITE_THEME,
        slug,
        title: name,
        description: "A custom template that can be applied to any post or page.",
        content: [],
        status: "publish",
        source: "user",
        revision: 1,
        modified: now,
        modifiedBy: admin.state.user.id,
        createdAt: now,
        updatedAt: now,
      })
      return Astro.redirect(
        `/wa-admin/appearance/templates?created=${encodeURIComponent(slug)}`,
        303,
      )
    }
  }
  if (Astro.url.searchParams.get("created")) {
    notice = { kind: "success", message: msg("Custom template created.") }
  }
  const pageRows = await ctx.platform.db.client
    .select({ id: entries.id, title: entries.title, slug: entries.slug, status: entries.status })
    .from(entries)
    .where(and(eq(entries.collection, "pages"), isNull(entries.deletedAt)))
    .limit(20)
    .catch(() => [])
  const storedTemplates = await ctx.platform.db.client
    .select()
    .from(themeTemplates)
    .where(eq(themeTemplates.theme, SITE_THEME))
    .catch(() => [])
  const extraTemplates = storedTemplates
    .filter(
      (row) =>
        row.slug !== "front-page" && !DEFAULT_TEMPLATES.some((item) => item.slug === row.slug),
    )
    .map((row) => ({
      slug: row.slug,
      title: row.title,
      description: row.description ?? "",
      source: row.source,
    }))
  const allTemplates = [
    ...DEFAULT_TEMPLATES.map((item) => ({ ...item, source: "theme" })),
    ...extraTemplates,
  ]
  const editedSlugs = new Set(
    storedTemplates
      .filter((row) => Array.isArray(row.content) || row.source === "user")
      .map((row) => row.slug),
  )
  const search = (Astro.url.searchParams.get("s") ?? "").trim()
  const term = search.toLowerCase()
  const templates = allTemplates
    .filter(
      (item) =>
        !term || `${item.title} ${item.description} ${item.slug}`.toLowerCase().includes(term),
    )
    .map((item) => ({ ...item, edited: editedSlugs.has(item.slug) }))
  return {
    notice,
    resetNotice: Astro.url.searchParams.has("reset"),
    templateError,
    templates,
    search,
    pageRows,
  }
}

export const templatePreviewLabel = (title: string) => {
  if (title === "Blog Home") return ["Blog", "Hello world!", "Welcome to your site."]
  if (title === "All Archives") return ["Archive type: Name", "Posts from this archive."]
  if (title === "Index") return ["Blog", "Latest posts."]
  if (title === "Page: 404") return ["Page not found", "Try a search."]
  if (title === "Pages") return ["Title", "Page content."]
  if (title === "Search Results") return ['Search results for "search term"', "No results."]
  if (title === "Single Posts") return ["Post title", "Post content."]
  return ["Title", "Template preview."]
}
