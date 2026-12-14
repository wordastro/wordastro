// Comments list screen (docs/06 §5): URL state, row/bulk actions, inline replies and notices.
import {
  type CommentAction,
  type CommentListInput,
  type CommentPage,
  type CommentView,
  commentListSchema,
  listComments,
  moderateComments,
  replyToComment,
  ServiceError,
} from "@wa/core"
import { msg, type WaI18n } from "@wa/i18n"
import type { AstroGlobal } from "astro"
import { type AdminContext, requireAdmin } from "./admin"

export const COMMENTS = "/wa-admin/comments"

export const STATUS_TABS = [
  { key: "all", label: msg("All") },
  { key: "mine", label: msg("Mine") },
  { key: "pending", label: msg("Pending") },
  { key: "approved", label: msg("Approved") },
  { key: "spam", label: msg("Spam") },
  { key: "trash", label: msg("Trash") },
] as const

export const TYPE_FILTERS = [
  { value: "all", label: msg("All comment types") },
  { value: "comment", label: msg("Comments") },
  { value: "pings", label: msg("Pings") },
]

export interface CommentsState {
  status: string
  type: string
  s: string
  entry: string
  page: number
}

export interface Notice {
  kind: "success" | "error"
  message: string
}

export interface CommentsScreen {
  admin: AdminContext
  state: CommentsState
  result: CommentPage
  notice: Notice | null
  bulkActions: { value: CommentAction; label: string }[]
}

const DONE: Record<string, string> = {
  approve: msg("{count, plural, one {# comment approved.} other {# comments approved.}}"),
  unapprove: msg("{count, plural, one {# comment unapproved.} other {# comments unapproved.}}"),
  spam: msg("{count, plural, one {# comment marked as spam.} other {# comments marked as spam.}}"),
  trash: msg(
    "{count, plural, one {# comment moved to the Trash.} other {# comments moved to the Trash.}}",
  ),
  restore: msg("{count, plural, one {# comment restored.} other {# comments restored.}}"),
  delete: msg(
    "{count, plural, one {# comment permanently deleted.} other {# comments permanently deleted.}}",
  ),
}

/** Query string → state; invalid values fall back to the defaults. */
export function readCommentsState(params: URLSearchParams): CommentsState {
  const parsed = commentListSchema.safeParse({
    status: params.get("comment_status") || undefined,
    comment_type: params.get("comment_type") || undefined,
    s: params.get("s")?.trim().slice(0, 200) || undefined,
    entry: params.get("entry") || undefined,
    page: params.get("paged") || undefined,
  })
  const query = parsed.success ? parsed.data : commentListSchema.parse({})
  return {
    status: query.status,
    type: query.comment_type,
    s: query.s ?? "",
    entry: query.entry ?? "",
    page: query.page,
  }
}

/** The list URL for `state` with `change` applied; defaults are left out, other changes reset the page. */
export function commentsHref(state: CommentsState, change: Partial<CommentsState> = {}): string {
  const next = { ...state, ...change }
  if (change.page === undefined) next.page = 1
  const params = new URLSearchParams()
  if (next.status !== "all") params.set("comment_status", next.status)
  if (next.type !== "all") params.set("comment_type", next.type)
  if (next.s) params.set("s", next.s)
  if (next.entry) params.set("entry", next.entry)
  if (next.page > 1) params.set("paged", String(next.page))
  const query = params.toString()
  return query ? `${COMMENTS}?${query}` : COMMENTS
}

/** Row actions for a comment in its current status. */
export function rowActions(row: CommentView): { label: string; action: CommentAction }[] {
  if (row.status === "spam") {
    return [
      { label: msg("Not Spam"), action: "restore" },
      { label: msg("Delete Permanently"), action: "delete" },
    ]
  }
  if (row.status === "trash") {
    return [
      { label: msg("Restore"), action: "restore" },
      { label: msg("Delete Permanently"), action: "delete" },
    ]
  }
  return [
    row.status === "approved"
      ? { label: msg("Unapprove"), action: "unapprove" }
      : { label: msg("Approve"), action: "approve" },
    { label: msg("Spam"), action: "spam" },
    { label: msg("Trash"), action: "trash" },
  ]
}

function bulkFor(status: string): CommentsScreen["bulkActions"] {
  if (status === "spam" || status === "trash") {
    return [
      { value: "restore", label: status === "spam" ? msg("Not spam") : msg("Restore") },
      { value: "delete", label: msg("Delete permanently") },
    ]
  }
  return [
    { value: "unapprove", label: msg("Unapprove") },
    { value: "approve", label: msg("Approve") },
    { value: "spam", label: msg("Mark as spam") },
    { value: "trash", label: msg("Move to Trash") },
  ]
}

/** Handles a posted reply, row action or bulk action; returns the notice query to redirect with. */
async function applyPost(admin: AdminContext, form: FormData): Promise<string> {
  const replyTo = String(form.get("reply_to") ?? "")
  if (replyTo) {
    await replyToComment(admin.ctx, replyTo, { content: String(form.get("reply_content") ?? "") })
    return "replied=1"
  }
  const [rowAction, rowId] = String(form.get("row_action") ?? "").split(":")
  const action = rowAction || String(form.get("action") ?? "")
  const ids = rowAction ? [rowId ?? ""] : form.getAll("ids").map(String)
  if (!(action in DONE))
    throw new ServiceError(422, "VALIDATION_ERROR", msg("Choose a bulk action"))
  if (ids.length === 0)
    throw new ServiceError(422, "VALIDATION_ERROR", msg("Select at least one comment"))
  const done = await moderateComments(admin.ctx, { action: action as CommentAction, ids })
  return `done=${done.action}&count=${done.count}`
}

/** Loads the list, or returns the redirect to send instead (after a POST or without access). */
export async function loadComments(Astro: AstroGlobal): Promise<CommentsScreen | Response> {
  const admin = await requireAdmin(Astro, "comments:moderate")
  if (admin instanceof Response) return admin
  const state = readCommentsState(Astro.url.searchParams)
  let notice: Notice | null = null

  if (Astro.request.method === "POST") {
    try {
      const query = await applyPost(admin, await Astro.request.formData())
      const back = commentsHref(state, { page: state.page })
      return Astro.redirect(`${back}${back.includes("?") ? "&" : "?"}${query}`, 303)
    } catch (error) {
      if (!(error instanceof ServiceError)) throw error
      const fields = Object.values(error.fields ?? {})
      notice = { kind: "error", message: fields[0] ?? error.message }
      Astro.response.status = error.status
    }
  }
  const params = Astro.url.searchParams
  const count = Number(params.get("count"))
  const done = DONE[params.get("done") ?? ""]
  if (done && count > 0) {
    notice = { kind: "success", message: admin.i18n.t(done, { count }) }
  }
  if (params.get("replied") === "1") notice = { kind: "success", message: msg("Reply posted.") }

  const input: CommentListInput = {
    status: state.status as CommentListInput["status"],
    comment_type: state.type as CommentListInput["comment_type"],
    s: state.s || undefined,
    entry: state.entry || undefined,
    page: state.page,
  }
  const result = await listComments(admin.ctx, input)
  return { admin, state, result, notice, bulkActions: bulkFor(state.status) }
}

/** Two-letter avatar initials; no external avatar service is called. */
export function initials(name: string | null): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean)
  const letters =
    parts.length > 1 ? `${parts[0]?.[0]}${parts.at(-1)?.[0]}` : (parts[0] ?? "?").slice(0, 2)
  return letters.toUpperCase()
}

/** `2026/12/13 at 16:39` (UTC); `t` translates the "at". */
export function submittedOn(iso: string, t?: WaI18n["t"]): string {
  const date = iso.slice(0, 10).replaceAll("-", "/")
  const time = iso.slice(11, 16)
  return t ? t("{date} at {time}", { date, time }) : `${date} at ${time}`
}

/** Admin edit screen of the entry a comment belongs to. */
export function entryEditHref(collection: string, id: string): string {
  const base =
    collection === "posts" || collection === "pages"
      ? `/wa-admin/${collection}`
      : `/wa-admin/c/${collection}`
  return `${base}/${id}`
}
