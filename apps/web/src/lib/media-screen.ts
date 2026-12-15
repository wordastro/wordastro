// Media → Library and Add Media File (docs/06 §4.1-4.2): query state, uploads and bulk delete.
import {
  deleteMedia,
  listMedia,
  type MediaListInput,
  type MediaPage,
  maxUploadSize,
  mediaListSchema,
  mediaMonths,
  ServiceError,
  uploadMedia,
} from "@wa/core"
import { msg } from "@wa/i18n"
import type { AstroGlobal } from "astro"
import { type AdminContext, requireAdmin } from "./admin"
import { readUploadForm } from "./upload-form"

export { readUploadForm }

export const LIBRARY = "/wa-admin/media"

export const TYPE_FILTERS = [
  { value: "", label: msg("All media items") },
  { value: "images", label: msg("Images") },
  { value: "audio", label: msg("Audio") },
  { value: "video", label: msg("Video") },
  { value: "documents", label: msg("Documents") },
  { value: "spreadsheets", label: msg("Spreadsheets") },
  { value: "archives", label: msg("Archives") },
  { value: "unattached", label: msg("Unattached") },
  { value: "mine", label: msg("Mine") },
]

export interface LibraryState {
  mode: "grid" | "list"
  type: string
  m: string
  s: string
  page: number
}

export interface Notice {
  kind: "success" | "error"
  message: string
}

export interface LibraryScreen {
  admin: AdminContext
  state: LibraryState
  result: MediaPage
  months: { value: string; label: string }[]
  notice: Notice | null
  errors: string[]
  maxSize: number
}

/** Query string → state; invalid values fall back to the defaults. */
export function readLibraryState(params: URLSearchParams): LibraryState {
  const parsed = mediaListSchema.safeParse({
    type: params.get("type") || undefined,
    m: params.get("m") || undefined,
    s: params.get("s")?.trim().slice(0, 200) || undefined,
    page: params.get("paged") || undefined,
  })
  const query = parsed.success ? parsed.data : mediaListSchema.parse({})
  return {
    mode: params.get("mode") === "list" ? "list" : "grid",
    type: query.type ?? "",
    m: query.m ?? "",
    s: query.s ?? "",
    page: query.page,
  }
}

/** The library URL for `state` with `change` applied; default values are left out. */
export function libraryHref(state: LibraryState, change: Partial<LibraryState> = {}): string {
  const next = { ...state, ...change }
  const params = new URLSearchParams()
  if (next.mode === "list") params.set("mode", "list")
  if (next.type) params.set("type", next.type)
  if (next.m) params.set("m", next.m)
  if (next.s) params.set("s", next.s)
  if (next.page > 1) params.set("paged", String(next.page))
  const query = params.toString()
  return query ? `${LIBRARY}?${query}` : LIBRARY
}

export const TOO_LARGE = msg("The upload is too large (100 MB per request at most).")

/** Uploads every posted `file`; returns the count stored and one translated message per rejected file. */
export async function uploadFiles(
  admin: AdminContext,
  form: FormData,
): Promise<{ count: number; errors: string[] }> {
  const files = form
    .getAll("file")
    .filter((file): file is File => file instanceof File && file.size > 0)
  const { t } = admin.i18n
  if (files.length === 0) return { count: 0, errors: [t("Choose at least one file to upload.")] }
  const errors: string[] = []
  let count = 0
  for (const file of files.slice(0, 20)) {
    try {
      await uploadMedia(admin.ctx, file)
      count += 1
    } catch (error) {
      if (!(error instanceof ServiceError)) throw error
      errors.push(`${t("“{name}” has failed to upload.", { name: file.name })} ${t(error.message)}`)
    }
  }
  return { count, errors }
}

function withParam(href: string, key: string, value: number): string {
  return `${href}${href.includes("?") ? "&" : "?"}${key}=${value}`
}

async function deleteSelected(admin: AdminContext, form: FormData): Promise<number> {
  const [rowAction, rowId] = String(form.get("row_action") ?? "").split(":")
  const ids = rowAction === "delete" ? [rowId ?? ""] : form.getAll("ids").map(String)
  if (!rowAction && form.get("action") !== "delete") {
    throw new ServiceError(422, "VALIDATION_ERROR", msg("Choose a bulk action"))
  }
  if (ids.length === 0 || ids.length > 100) {
    throw new ServiceError(422, "VALIDATION_ERROR", msg("Select between 1 and 100 items"))
  }
  for (const id of ids) await deleteMedia(admin.ctx, id)
  return ids.length
}

/** Loads the library, or returns the redirect to send instead (after a POST or without access). */
export async function loadLibrary(Astro: AstroGlobal): Promise<LibraryScreen | Response> {
  const admin = await requireAdmin(Astro, "media:upload")
  if (admin instanceof Response) return admin
  const state = readLibraryState(Astro.url.searchParams)
  let notice: Notice | null = null
  let errors: string[] = []
  const { t, dateLocale } = admin.i18n

  if (Astro.request.method === "POST") {
    const form = await readUploadForm(Astro.request)
    try {
      if (!form) {
        errors = [t(TOO_LARGE)]
        Astro.response.status = 413
      } else if (form.get("do") === "upload") {
        const result = await uploadFiles(admin, form)
        errors = result.errors
        if (errors.length === 0) {
          return Astro.redirect(withParam(libraryHref(state), "uploaded", result.count), 303)
        }
        Astro.response.status = 422
      } else {
        const count = await deleteSelected(admin, form)
        return Astro.redirect(withParam(libraryHref(state), "deleted", count), 303)
      }
    } catch (error) {
      if (!(error instanceof ServiceError)) throw error
      notice = { kind: "error", message: error.message }
      Astro.response.status = error.status
    }
  }
  const uploaded = Number(Astro.url.searchParams.get("uploaded"))
  if (uploaded > 0) {
    const message = t("{count, plural, one {# file uploaded.} other {# files uploaded.}}", {
      count: uploaded,
    })
    notice = { kind: "success", message }
  }
  const deleted = Number(Astro.url.searchParams.get("deleted"))
  if (deleted > 0) {
    const message = t(
      "{count, plural, one {# media file permanently deleted.} other {# media files permanently deleted.}}",
      { count: deleted },
    )
    notice = { kind: "success", message }
  }
  const generated = Number(Astro.url.searchParams.get("generated"))
  if (generated > 0) {
    notice = {
      kind: "success",
      message: t("{count, plural, one {# image generated.} other {# images generated.}}", {
        count: generated,
      }),
    }
  }

  const input: MediaListInput = {
    type: (state.type || undefined) as MediaListInput["type"],
    m: state.m || undefined,
    s: state.s || undefined,
    page: state.page,
    perPage: state.mode === "list" ? 20 : 40,
  }
  const result = await listMedia(admin.ctx, input)
  const months = (await mediaMonths(admin.ctx)).map((month) => ({
    value: month.replace("-", ""),
    label: new Date(`${month}-01T00:00:00Z`).toLocaleDateString(dateLocale, {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }),
  }))
  const maxSize = await maxUploadSize(admin.ctx.platform)
  return { admin, state, result, months, notice, errors, maxSize }
}

/** `1.2 MB` style size for the detail and list views, with `locale` digits. */
export function formatBytes(bytes: number, locale = "en-US"): string {
  if (bytes < 1024) return `${bytes.toLocaleString(locale)} B`
  const units = ["KB", "MB", "GB"]
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  const digits = value < 10 ? 1 : 0
  const text = value.toLocaleString(locale, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
  return `${text} ${units[unit]}`
}
