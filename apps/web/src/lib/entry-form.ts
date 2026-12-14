// Reads the Add/Edit entry form (docs/06 §3.2) into service input; services validate it.
import { type EntryUpdateInput, type EntryView, ServiceError, slugify } from "@wa/core"
import { msg } from "@wa/i18n"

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
  /** The block editor sent the body (JSON tree in `content`). */
  blocks: boolean
}

const STATUSES: EntryStatus[] = ["draft", "pending", "private", "published"]

/** `datetime-local` value (UTC) of an ISO date. */
export const toLocalInput = (iso: string | null | undefined) => (iso ? iso.slice(0, 16) : "")

const text = (form: FormData, name: string) => {
  const value = form.get(name)
  return typeof value === "string" ? value : null
}

export function parseEntryForm(form: FormData, entry: EntryView | null): EntryForm {
  const action = (
    ["publish", "trash"].includes(text(form, "do") ?? "") ? text(form, "do") : "save"
  ) as EntryAction
  const status = text(form, "status") as EntryStatus
  const current = (entry?.status ?? "draft") as EntryStatus
  const desired: EntryStatus =
    action === "publish" ? "published" : STATUSES.includes(status) ? status : current
  const input: EntryUpdateInput = {
    title: text(form, "title")?.trim() || null,
    excerpt: text(form, "excerpt")?.trim() || null,
    commentStatus: form.get("comment_status") === "open" ? "open" : "closed",
  }
  const blocks = text(form, "content_format") === "blocks"
  const body = text(form, "content")
  if (body !== null) input.content = blocks ? parseBlocks(body) : body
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
  return { action, desired, input, terms, blocks }
}

/** The block editor's JSON; the entry services validate the tree itself. */
export function parseBlocks(body: string): unknown {
  try {
    return JSON.parse(body)
  } catch {
    throw new ServiceError(422, "VALIDATION_ERROR", msg("Invalid request"), {
      content: msg("Block content is not valid JSON"),
    })
  }
}
