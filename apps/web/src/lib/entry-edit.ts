// Add/Edit entry screen (docs/06 §3.2): loads the side panel data and applies a save.
import { createCoreRegistry, fromMarkdown, toMarkdown, validateDocument } from "@wa/blocks"
import { buildPermalink, loadPermalinkConfig } from "@wa/content"
import {
  type CollectionWithFields,
  can,
  createEntry,
  createPreviewUrl,
  type EntryView,
  ensureTerms,
  entryFieldGroups,
  getEditLock,
  getEntry,
  listAuthors,
  listEntries,
  listEntryTerms,
  listMedia,
  listRevisions,
  listTerms,
  loadCollection,
  type MediaView,
  publishEntry,
  ServiceError,
  setEntryTerms,
  taxonomiesFor,
  trashEntry,
  unpublishEntry,
  updateEntry,
} from "@wa/core"
import type { Taxonomy, Term } from "@wa/db"
import { msg } from "@wa/i18n"
import { loadClassValidator } from "@wa/style/delta"
import type { AstroGlobal } from "astro"
import { type AdminContext, requireAdmin } from "./admin"
import { type EntryForm, parseEntryForm } from "./entry-form"
import { type EditorComponent, editorComponents } from "./site-design"

export interface TaxonomyBox {
  taxonomy: Taxonomy
  terms: Term[]
  selected: Term[]
}

export interface EntryEditScreen {
  admin: AdminContext
  collection: CollectionWithFields
  base: string
  entry: EntryView | null
  /** Markdown body for the Markdown/MDX editor; blocks entries are converted on load. */
  body: string
  /** Block tree for the block editor; Markdown entries are converted on load. */
  blockContent: unknown
  /** The entry was stored as blocks and will be saved as Markdown on the next save. */
  converted: boolean
  permalink: string | null
  previewUrl: string | null
  authors: { id: string; name: string }[] | null
  parents: EntryView[] | null
  boxes: TaxonomyBox[]
  /** Recent library images for the featured image picker and the inserter's Media tab. */
  images: MediaView[]
  revisions: number
  /** Revision snapshots newest first, for the Post tab's Revisions panel. */
  revisionList: Awaited<ReturnType<typeof listRevisions>>
  /** Active edit lock on this entry (docs/07 §4.8). */
  lock: { userName: string; mine: boolean } | null
  /** Field groups matching this collection, used to group the custom field panels. */
  fieldGroups: { key: string; title: string; settings: Record<string, unknown> }[]
  /** Template/deployed components for the Markdown editor's Insert component dialog. */
  components: EditorComponent[]
  words: number
  canPublish: boolean
  /** Translated "Edit Post" / "Add New Post". */
  heading: string
  notice: { kind: "success" | "error"; message: string } | null
}

const MESSAGES: Record<string, string> = {
  published: msg("{name} published."),
  updated: msg("{name} updated."),
  saved: msg("{name} draft saved."),
  restored: msg("{name} restored."),
}

/** Post format names for the format pickers. */
export const FORMAT_LABELS: Record<string, string> = {
  standard: msg("Standard"),
  aside: msg("Aside"),
  chat: msg("Chat"),
  gallery: msg("Gallery"),
  link: msg("Link"),
  image: msg("Image"),
  quote: msg("Quote"),
  status: msg("Status"),
  video: msg("Video"),
  audio: msg("Audio"),
}

export const listBase = (slug: string) =>
  slug === "posts" || slug === "pages" ? `/wa-admin/${slug}` : `/wa-admin/c/${slug}`

/** Runs the save; returns the edit URL to redirect to. `track` learns the id once created. */
async function applySave(
  admin: AdminContext,
  slug: string,
  entry: EntryView | null,
  form: EntryForm,
  track: (id: string) => void,
): Promise<string> {
  const { ctx } = admin
  const base = listBase(slug)
  if (form.action === "trash" && entry) {
    await trashEntry(ctx, entry.id)
    return `${base}?trashed=1`
  }
  const plain = form.desired === "published" ? undefined : form.desired
  let saved: EntryView
  if (!entry) {
    saved = await createEntry(ctx, {
      ...form.input,
      collection: slug,
      contentFormat: form.input.contentFormat ?? "blocks",
      status: plain ?? "draft",
    })
    track(saved.id)
  } else {
    saved = await updateEntry(ctx, entry.id, { ...form.input, status: plain })
    if (entry.status === "published" && plain) {
      saved = await unpublishEntry(ctx, saved.id)
      if (plain !== "draft") saved = await updateEntry(ctx, saved.id, { status: plain })
    }
  }
  for (const choice of form.terms) {
    const ids = choice.names ? await ensureTerms(ctx, choice.taxonomy, choice.names) : choice.ids
    await setEntryTerms(ctx, saved.id, choice.taxonomy, ids ?? [])
  }
  let message = entry?.status === "published" ? "updated" : "saved"
  if (form.desired === "published" && saved.status !== "published") {
    saved = await publishEntry(ctx, saved.id)
    message = "published"
  }
  return `${base}/${saved.id}?message=${message}`
}

/** Loads the screen for `id` (`new` for Add New), or the redirect/404 response instead. */
export async function loadEntryEditor(
  Astro: AstroGlobal,
  slug: string,
  id: string,
): Promise<EntryEditScreen | Response> {
  const isNew = id === "new"
  const admin = await requireAdmin(Astro, isNew ? "content:create" : undefined)
  if (admin instanceof Response) return admin
  const { ctx } = admin
  const collection = await loadCollection(ctx, slug)
  if (!collection?.active) return new Response(null, { status: 404 })
  const find = async (entryId: string) => {
    const found = await getEntry(ctx, entryId).catch((error: unknown) => {
      if (error instanceof ServiceError && error.status === 404) return null
      throw error
    })
    return found?.collection === slug ? found : null
  }
  const { t, dateLocale } = admin.i18n
  const singular = t(collection.labelSingular)
  let entry = isNew ? null : await find(id)
  if (!isNew && !entry) return new Response(null, { status: 404 })

  let notice: EntryEditScreen["notice"] = null
  /** A rejected submission, shown again so the user does not lose what they wrote. */
  let submittedBody: string | null = null
  if (Astro.request.method === "POST") {
    const created = { id: "" }
    const data = await Astro.request.formData()
    try {
      const form = parseEntryForm(data, entry, collection.fields)
      const savedUrl = await applySave(admin, slug, entry, form, (value) => {
        created.id = value
      })
      const keepMarkdown =
        Astro.url.searchParams.get("editor") === "markdown" ? "editor=markdown" : ""
      if (!keepMarkdown) return Astro.redirect(savedUrl, 303)
      return Astro.redirect(`${savedUrl}${savedUrl.includes("?") ? "&" : "?"}${keepMarkdown}`, 303)
    } catch (error) {
      if (!(error instanceof ServiceError)) throw error
      const fields = Object.values(error.fields ?? {}).map((text) => t(text))
      const message =
        error.code === "VERSION_CONFLICT"
          ? t(
              "Someone else changed this entry while you were editing. Review the current version and save again.",
            )
          : `${t(error.message)}${fields.length ? `: ${fields.join(" ")}` : ""}`
      notice = { kind: "error", message }
      Astro.response.status = error.status
      const submitted = data.get("content")
      if (typeof submitted === "string") submittedBody = submitted
      if (created.id) entry = await find(created.id)
      else if (entry) entry = await find(entry.id)
      if (!isNew && !entry) return Astro.redirect(listBase(slug), 303)
    }
  }
  const done = MESSAGES[Astro.url.searchParams.get("message") ?? ""]
  if (!notice && done) notice = { kind: "success", message: t(done, { name: singular }) }
  const heading = entry
    ? t("Edit {name}", { name: singular })
    : t("Add New {name}", { name: singular, lower: singular.toLocaleLowerCase(dateLocale) })
  const panel = await sidePanel(admin, collection, entry)
  return {
    ...panel,
    ...(submittedBody !== null ? { body: submittedBody } : {}),
    heading,
    notice,
  }
}

/** Blocks entries open as Markdown; styled/unknown blocks survive as `:::wa` directives. */
async function blocksToMarkdown(content: unknown): Promise<string> {
  if (!Array.isArray(content)) return ""
  const registry = createCoreRegistry()
  const isValidClass = await loadClassValidator()
  const checked = validateDocument(content, registry, { isValidClass })
  return checked.ok ? toMarkdown(checked.blocks, registry) : ""
}

async function sidePanel(
  admin: AdminContext,
  collection: CollectionWithFields,
  entry: EntryView | null,
): Promise<Omit<EntryEditScreen, "notice" | "heading">> {
  const { ctx } = admin
  const user = ctx.user
  const content = entry?.content ?? null
  const converted = entry?.contentFormat === "blocks"
  const body = converted
    ? await blocksToMarkdown(content)
    : typeof content === "string"
      ? content
      : ""
  let blockContent: unknown = []
  if (entry?.contentFormat === "blocks" && Array.isArray(content)) {
    blockContent = content
  } else if (typeof content === "string" && content.trim()) {
    try {
      blockContent = fromMarkdown(content, createCoreRegistry())
    } catch {
      blockContent = []
    }
  }
  let permalink: string | null = null
  let previewUrl: string | null = null
  if (entry) {
    const config = await loadPermalinkConfig(ctx.platform)
    const route = config.routes.find((candidate) => candidate.collection === collection.slug)
    if (route) permalink = buildPermalink(route.pattern, entry, config.trailingSlash)
    previewUrl =
      (await createPreviewUrl(ctx, collection.slug, entry.id).catch(() => null))?.url ?? null
  }
  const assigned = entry ? await listEntryTerms(ctx, entry.id) : []
  const boxes: TaxonomyBox[] = []
  for (const taxonomy of await taxonomiesFor(ctx, collection.slug)) {
    boxes.push({
      taxonomy,
      terms: await listTerms(ctx, taxonomy.name),
      selected: assigned.filter((term) => term.taxonomy === taxonomy.name),
    })
  }
  const parents = collection.hierarchical
    ? (await listEntries(ctx, { collection: collection.slug, limit: 100 })).items.filter(
        (item) => item.id !== entry?.id,
      )
    : null
  const fieldGroups = await entryFieldGroups(ctx, collection.slug, {
    postStatus: entry?.status ?? "draft",
    postTemplate: entry?.template ?? "",
    pageTemplate: entry?.template ?? "",
    postFormat: entry?.postFormat ?? "",
    currentUser: user?.id ?? "",
    currentUserRole: user?.role ?? "",
    page: entry?.id ?? "",
  }).catch(() => [])
  const visibleGroupIds = new Set(fieldGroups.map((group) => group.key))
  const visibleCollection = {
    ...collection,
    fields: collection.fields.filter(
      (field) => !field.groupId || visibleGroupIds.has(field.groupId),
    ),
  }
  const revisionList = entry ? await listRevisions(ctx, entry.id) : []
  const lock = entry
    ? await getEditLock(ctx, entry.id)
        .then((found) => (found ? { userName: found.userName, mine: found.mine } : null))
        .catch(() => null)
    : null
  return {
    admin,
    collection: visibleCollection,
    base: listBase(collection.slug),
    entry,
    body,
    blockContent,
    converted,
    permalink,
    previewUrl,
    authors: can(user, "content:edit_others") ? await listAuthors(ctx) : null,
    parents,
    boxes,
    // shortcut: the latest 40 images only; a searchable library modal replaces it with more media.
    images: (await listMedia(ctx, { type: "images" }).catch(() => null))?.items ?? [],
    revisions: revisionList.length,
    revisionList,
    lock,
    fieldGroups,
    components: await editorComponents(admin).catch(() => []),
    // shortcut: whitespace word count; the reading-time recipe (docs/06 §3.2) replaces it.
    words: body ? body.trim().split(/\s+/).filter(Boolean).length : 0,
    canPublish: can(user, "content:publish_others", { authorId: entry?.authorId ?? user?.id }),
  }
}
