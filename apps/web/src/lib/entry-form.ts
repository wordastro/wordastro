// Reads the Add/Edit entry form (docs/06 §3.2) into service input; services validate it.
import { type EntrySeo, type EntryUpdateInput, type EntryView, slugify } from "@wa/core"
import type { Field } from "@wa/db"

export type EntryAction = "save" | "publish" | "trash"
export type EntryStatus = "draft" | "pending" | "private" | "published"

export interface TermChoice {
  taxonomy: string
  /** Checked term ids (hierarchical taxonomies). */
  ids?: string[]
  /** Typed names (flat taxonomies), created when missing. */
  names?: string[]
}

export interface EntryForm {
  action: EntryAction
  /** The status the entry should end up in. */
  desired: EntryStatus
  input: EntryUpdateInput
  terms: TermChoice[]
}

const STATUSES: EntryStatus[] = ["draft", "pending", "private", "published"]

/** `datetime-local` value (UTC) of an ISO date. */
export const toLocalInput = (iso: string | null | undefined) => (iso ? iso.slice(0, 16) : "")

const text = (form: FormData, name: string) => {
  const value = form.get(name)
  return typeof value === "string" ? value : null
}

/** Browsers submit form line breaks as CRLF; store Markdown and text fields with LF. */
const lf = (value: string) => value.replace(/\r\n?/g, "\n")

const LAYOUT_TYPES = new Set(["message", "accordion", "tab"])

/** Reads custom field inputs (`field:<slug>`) into typed `data` values for the service validator. */
export function parseFieldData(
  form: FormData,
  fields: Field[],
): Record<string, unknown> | undefined {
  if (fields.length === 0) return undefined
  const data: Record<string, unknown> = {}
  for (const field of fields) {
    if (LAYOUT_TYPES.has(field.type)) continue
    const name = `field:${field.slug}`
    if (field.type === "boolean" || field.type === "trueFalse") {
      data[field.slug] = form.get(name) !== null
      continue
    }
    if (
      field.type === "multiSelect" ||
      field.type === "checkbox" ||
      field.type === "gallery" ||
      field.type === "relationship"
    ) {
      data[field.slug] = form.getAll(name).map(String)
      continue
    }
    const raw = form.get(name)
    if (raw === null) continue
    const text = String(raw)
    if (text === "") {
      data[field.slug] = null
      continue
    }
    if (field.type === "number" || field.type === "integer" || field.type === "range") {
      const parsed = Number(text)
      data[field.slug] = Number.isFinite(parsed) ? parsed : text
    } else if (
      field.type === "json" ||
      field.type === "repeater" ||
      field.type === "group" ||
      field.type === "flexibleContent" ||
      field.type === "blocks" ||
      field.type === "object"
    ) {
      try {
        data[field.slug] = JSON.parse(text)
      } catch {
        data[field.slug] = text
      }
    } else {
      data[field.slug] = lf(text)
    }
  }
  return data
}

/** Reads the SEO panel inputs (`seo_*`) into the `data.seo` object, or null when all are empty. */
export function parseSeoForm(form: FormData): EntrySeo | null {
  const seo: EntrySeo = {}
  const title = text(form, "seo_title")?.trim()
  const description = text(form, "seo_description")?.replace(/\r\n?/g, "\n").trim()
  const focusKeyphrase = text(form, "seo_focus_keyphrase")?.trim()
  const canonical = text(form, "seo_canonical")?.trim()
  const ogTitle = text(form, "seo_og_title")?.trim()
  const ogDescription = text(form, "seo_og_description")?.replace(/\r\n?/g, "\n").trim()
  const ogImage = text(form, "seo_og_image")?.trim()
  const schemaType = text(form, "seo_schema_type")?.trim()
  const maxImagePreview = text(form, "seo_max_image_preview")?.trim()
  const maxSnippetRaw = text(form, "seo_max_snippet")?.trim()
  if (title) seo.title = title
  if (description) seo.description = description
  if (focusKeyphrase) seo.focusKeyphrase = focusKeyphrase
  if (canonical) seo.canonical = canonical
  if (ogTitle) seo.ogTitle = ogTitle
  if (ogDescription) seo.ogDescription = ogDescription
  if (ogImage) seo.ogImage = ogImage
  if (schemaType) seo.schemaType = schemaType as EntrySeo["schemaType"]
  if (form.get("seo_noindex") === "1") seo.noindex = true
  if (form.get("seo_nofollow") === "1") seo.nofollow = true
  if (form.get("seo_exclude_sitemap") === "1") seo.excludeFromSitemap = true
  if (form.get("seo_noarchive") === "1") seo.noarchive = true
  if (form.get("seo_nosnippet") === "1") seo.nosnippet = true
  if (form.get("seo_noimageindex") === "1") seo.noimageindex = true
  if (maxImagePreview === "none" || maxImagePreview === "standard" || maxImagePreview === "large") {
    seo.maxImagePreview = maxImagePreview
  }
  if (maxSnippetRaw !== "") {
    const parsed = Number(maxSnippetRaw)
    if (Number.isInteger(parsed) && parsed >= -1 && parsed <= 1000) seo.maxSnippet = parsed
  }
  return Object.keys(seo).length ? seo : null
}

export function parseEntryForm(
  form: FormData,
  entry: EntryView | null,
  fields: Field[] = [],
): EntryForm {
  const action = (
    ["publish", "trash"].includes(text(form, "do") ?? "") ? text(form, "do") : "save"
  ) as EntryAction
  const status = text(form, "status") as EntryStatus
  const current = (entry?.status ?? "draft") as EntryStatus
  const desired: EntryStatus =
    action === "publish" ? "published" : STATUSES.includes(status) ? status : current
  const input: EntryUpdateInput = {
    title: text(form, "title")?.trim() || null,
    excerpt: text(form, "excerpt")?.replace(/\r\n?/g, "\n").trim() || null,
    commentStatus: form.get("comment_status") === "open" ? "open" : "closed",
  }
  const body = text(form, "content")
  if (body !== null) {
    const contentFormat = text(form, "content_format")
    if (contentFormat === "blocks") {
      try {
        input.content = JSON.parse(body)
      } catch {
        input.content = body
      }
      input.contentFormat = "blocks"
    } else if (contentFormat === "mdx" || contentFormat === "html") {
      input.content = lf(body)
      input.contentFormat = contentFormat
    } else {
      input.content = lf(body)
      input.contentFormat = "markdown"
    }
  }
  const slug = slugify(text(form, "slug") ?? "")
  if (slug) input.slug = slug
  const version = Number(text(form, "version"))
  if (entry && Number.isInteger(version)) input.version = version

  const password = text(form, "password")
  if (form.get("clear_password") === "1") input.password = null
  else if (password) input.password = password
  // shortcut: the date is read and shown as UTC; the site timezone (docs/06 §11.1) applies later.
  const date = text(form, "published_at") ?? ""
  if (date && date !== toLocalInput(entry?.publishedAt)) input.publishedAt = `${date}:00.000Z`
  else if (!date && entry?.publishedAt && entry.status !== "published") input.publishedAt = null

  const author = text(form, "author_id")
  if (author) input.authorId = author
  const template = text(form, "template")
  if (template !== null) input.template = template || null
  const format = text(form, "post_format")
  if (format) input.postFormat = format as EntryUpdateInput["postFormat"]
  const parent = text(form, "parent_id")
  if (parent !== null) input.parentId = parent || null
  const featured = text(form, "featured_media_id")
  if (featured !== null) input.featuredMediaId = featured || null
  const order = Number.parseInt(text(form, "menu_order") ?? "", 10)
  if (Number.isFinite(order)) input.menuOrder = order

  const terms: TermChoice[] = []
  for (const taxonomy of form.getAll("taxonomy").map(String)) {
    const typed = text(form, `tags:${taxonomy}`)
    if (typed !== null) {
      const names = typed.split(",").map((name) => name.trim())
      terms.push({ taxonomy, names: names.filter(Boolean) })
    } else {
      terms.push({ taxonomy, ids: form.getAll(`terms:${taxonomy}`).map(String) })
    }
  }
  const data = parseFieldData(form, fields) ?? {}
  const hasSeoPanel = form.has("seo_title") || form.has("seo_description")
  if (hasSeoPanel) {
    const seo = parseSeoForm(form)
    if (seo) data.seo = seo
    else if (entry?.data && Object.hasOwn(entry.data, "seo")) data.seo = null
  }
  if (Object.keys(data).length > 0) input.data = data
  return { action, desired, input, terms }
}
