// Shared logic of the Posts, Pages and collection list screens (docs/06 §1).
import { readListState } from "@wa/admin/list-query"
import type { BulkAction, ListColumn, ListRow, ListTab } from "@wa/admin/list-types"
import { buildPermalink, loadPermalinkConfig } from "@wa/content"
import {
  type EntryTablePage,
  type EntryView,
  listEntryTable,
  loadCollection,
  restoreEntry,
  ServiceError,
  trashEntry,
} from "@wa/core"
import { msg, type WaI18n } from "@wa/i18n"
import type { AstroGlobal } from "astro"
import { type AdminContext, formatDate, requireAdmin } from "./admin"

const STATUS_LABELS: Record<string, string> = {
  published: msg("Published"),
  draft: msg("Drafts"),
  pending: msg("Pending"),
  scheduled: msg("Scheduled"),
  private: msg("Private"),
}
const ROW_STATES: Record<string, string> = {
  draft: msg("Draft"),
  pending: msg("Pending"),
  scheduled: msg("Scheduled"),
  private: msg("Private"),
}
const SORTABLE = ["title", "date"]
const NOTICES: Record<string, string> = {
  trashed: msg(
    "{count, plural, one {# item moved to the Trash.} other {# items moved to the Trash.}}",
  ),
  restored: msg(
    "{count, plural, one {# item restored from the Trash.} other {# items restored from the Trash.}}",
  ),
}

export const ENTRY_COLUMNS: ListColumn[] = [
  { key: "title", label: msg("Title"), sortable: true },
  { key: "status", label: msg("Status") },
  { key: "date", label: msg("Date"), sortable: true },
]

export interface EntriesScreen {
  admin: AdminContext
  base: string
  label: string
  singular: string
  table: EntryTablePage
  state: ReturnType<typeof readListState>
  tabs: ListTab[]
  rows: ListRow[]
  bulkActions: BulkAction[]
  notice: { kind: "success" | "error"; message: string } | null
}

/** Applies a bulk or row action (`trash` / `restore`) and returns how many entries changed. */
async function applyAction(
  admin: AdminContext,
  form: FormData,
): Promise<{ done: string; count: number }> {
  const [rowAction, rowId] = String(form.get("row_action") ?? "").split(":")
  const action = rowAction || String(form.get("action") ?? "")
  const ids = rowAction ? [rowId ?? ""] : form.getAll("ids").map(String)
  if (action !== "trash" && action !== "restore") {
    throw new ServiceError(422, "VALIDATION_ERROR", msg("Choose a bulk action"))
  }
  if (ids.length === 0 || ids.length > 100) {
    throw new ServiceError(422, "VALIDATION_ERROR", msg("Select between 1 and 100 items"))
  }
  for (const id of ids) {
    if (action === "trash") await trashEntry(admin.ctx, id)
    else await restoreEntry(admin.ctx, id)
  }
  return { done: action === "trash" ? "trashed" : "restored", count: ids.length }
}

function entryDate(row: EntryView, { t, dateLocale }: WaI18n): string {
  const when = formatDate(row.publishedAt ?? row.createdAt, dateLocale)
  return row.status === "published"
    ? t("Published {date}", { date: when })
    : t("Last Modified {date}", { date: when })
}

/** Loads one list screen, or returns the redirect/404 response to send instead. */
export async function loadEntriesScreen(
  Astro: AstroGlobal,
  slug: string,
): Promise<EntriesScreen | Response> {
  const admin = await requireAdmin(Astro)
  if (admin instanceof Response) return admin
  const collection = await loadCollection(admin.ctx, slug)
  if (!collection?.active) return new Response(null, { status: 404 })
  const base = slug === "posts" || slug === "pages" ? `/wa-admin/${slug}` : `/wa-admin/c/${slug}`
  const state = readListState(Astro.url.searchParams, SORTABLE)
  let notice: EntriesScreen["notice"] = null
  const { t } = admin.i18n

  if (Astro.request.method === "POST") {
    try {
      const { done, count } = await applyAction(admin, await Astro.request.formData())
      const back = new URL(Astro.url)
      back.searchParams.set(done, String(count))
      return Astro.redirect(back.pathname + back.search, 303)
    } catch (error) {
      if (!(error instanceof ServiceError)) throw error
      notice = { kind: "error", message: error.message }
      Astro.response.status = error.status
    }
  }
  for (const [key, text] of Object.entries(NOTICES)) {
    const count = Number(Astro.url.searchParams.get(key))
    if (count > 0) notice = { kind: "success", message: t(text, { count }) }
  }

  const table = await listEntryTable(admin.ctx, {
    collection: slug,
    status: state.status || undefined,
    s: state.s || undefined,
    orderby: state.orderby as "date" | "title",
    order: state.order,
    page: state.page,
  })
  const tabs: ListTab[] = [{ key: "", label: msg("All"), count: table.counts.all ?? 0 }]
  for (const [key, label] of Object.entries(STATUS_LABELS)) {
    const count = table.counts[key] ?? 0
    if (count > 0) tabs.push({ key, label, count })
  }
  if ((table.counts.trash ?? 0) > 0 || state.status === "trash") {
    tabs.push({ key: "trash", label: msg("Trash"), count: table.counts.trash ?? 0 })
  }

  const inTrash = state.status === "trash"
  const permalinks = await loadPermalinkConfig(admin.ctx.platform)
  const route = permalinks.routes.find((candidate) => candidate.collection === slug)
  const rows: ListRow[] = table.items.map((row) => {
    const title = row.title || t("(no title)")
    const actions: ListRow["actions"] = inTrash
      ? [{ label: msg("Restore"), submit: `restore:${row.id}` }]
      : [
          { label: msg("Edit"), href: `${base}/${row.id}` },
          { label: msg("Trash"), submit: `trash:${row.id}`, destructive: true },
        ]
    if (!inTrash && route && row.status === "published") {
      actions.push({
        label: msg("View"),
        href: buildPermalink(route.pattern, row, permalinks.trailingSlash),
      })
    }
    return {
      id: row.id,
      title,
      href: inTrash ? undefined : `${base}/${row.id}`,
      state: ROW_STATES[row.status],
      cells: {
        status: t(
          row.status === "published" ? "Published" : (ROW_STATES[row.status] ?? row.status),
        ),
        date: entryDate(row, admin.i18n),
      },
      actions,
    }
  })
  const bulkActions = inTrash
    ? [{ value: "restore", label: msg("Restore") }]
    : [{ value: "trash", label: msg("Move to Trash") }]
  return {
    admin,
    base,
    label: collection.label,
    singular: collection.labelSingular,
    table,
    state,
    tabs,
    rows,
    bulkActions,
    notice,
  }
}
