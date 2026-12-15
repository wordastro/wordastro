// Tools → Redirections and 404 Monitor (docs/11 seo §9-§10): rule CRUD and the miss log.
import {
  clearNotFound,
  createRedirect,
  deleteRedirect,
  importRedirects,
  listNotFound,
  listRedirects,
  type NotFoundLog,
  type Redirect,
  ServiceError,
  updateRedirect,
} from "@wa/core"
import { msg } from "@wa/i18n"
import type { AstroGlobal } from "astro"
import { type AdminContext, requireAdmin } from "./admin"
import { TOOLS } from "./tools-screen"

export const REDIRECTS = `${TOOLS}/redirects`
export const NOT_FOUND = `${REDIRECTS}?tab=404`

export interface RedirectsNotice {
  kind: "success" | "error"
  message: string
}

export interface RedirectsScreen {
  admin: AdminContext
  tab: "redirects" | "404"
  items: Redirect[]
  notFound: NotFoundLog[]
  editing: Partial<Redirect> | null
  notice: RedirectsNotice | null
  search: string
}

const CODES = ["301", "302", "307", "410", "451"]
const MATCHES = ["exact", "contains", "startsWith", "endsWith", "regex"]

function readRule(form: FormData): Parameters<typeof createRedirect>[1] {
  const text = (name: string) => String(form.get(name) ?? "").trim()
  const code = Number(text("code"))
  return {
    source: text("source"),
    ...(text("target") ? { target: text("target") } : {}),
    match: MATCHES.includes(text("match"))
      ? (text("match") as (typeof MATCHES)[number] as "exact")
      : "exact",
    code: (CODES.includes(String(code)) ? code : 301) as 301,
    ...(text("category") ? { category: text("category") } : {}),
    enabled: form.get("enabled") === "1",
  }
}

export async function loadRedirectsScreen(Astro: AstroGlobal): Promise<RedirectsScreen | Response> {
  const admin = await requireAdmin(Astro, "settings:manage")
  if (admin instanceof Response) return admin
  const { ctx } = admin
  const tab = Astro.url.searchParams.get("tab") === "404" ? "404" : "redirects"
  let notice: RedirectsNotice | null = null
  if (Astro.request.method === "POST") {
    const form = await Astro.request.formData()
    try {
      if (form.get("scope") === "import") {
        const upload = form.get("file")
        if (!(upload instanceof File) || upload.size === 0) {
          throw new ServiceError(422, "VALIDATION_ERROR", "Choose a CSV or JSON file to import.")
        }
        const data = await upload.text()
        const format = upload.name.toLowerCase().endsWith(".json") ? "json" : "csv"
        const result = await importRedirects(ctx, { format, data })
        const extra = result.errors.length ? ` ${result.errors[0]}` : ""
        return Astro.redirect(
          `${REDIRECTS}?message=${encodeURIComponent(
            `Imported redirects: ${result.created} created, ${result.skipped} skipped.${extra}`,
          )}`,
          303,
        )
      }
      if (form.get("scope") === "404") {
        await clearNotFound(ctx, String(form.get("id") ?? "") || undefined)
        return Astro.redirect(
          `${REDIRECTS}?tab=404&message=${encodeURIComponent("Log cleared.")}`,
          303,
        )
      }
      const action = String(form.get("action") ?? "")
      const id = String(form.get("id") ?? "")
      if (action === "bulk") {
        const operation = String(form.get("operation") ?? "")
        const ids = form.getAll("ids").map(String).filter(Boolean)
        if (ids.length === 0 || !["activate", "deactivate", "delete"].includes(operation)) {
          throw new ServiceError(
            422,
            "VALIDATION_ERROR",
            "Select at least one redirect and an action.",
          )
        }
        for (const target of ids) {
          if (operation === "delete") await deleteRedirect(ctx, target)
          else await updateRedirect(ctx, target, { enabled: operation === "activate" })
        }
        const done =
          operation === "delete"
            ? "deleted"
            : operation === "activate"
              ? "activated"
              : "deactivated"
        return Astro.redirect(
          `${REDIRECTS}?message=${encodeURIComponent(`Redirects ${done}: ${ids.length}.`)}`,
          303,
        )
      }
      if (action === "delete") {
        await deleteRedirect(ctx, id)
        return Astro.redirect(
          `${REDIRECTS}?message=${encodeURIComponent("Redirect deleted.")}`,
          303,
        )
      }
      if (action === "toggle") {
        await updateRedirect(ctx, id, { enabled: form.get("enabled") !== "1" })
        return Astro.redirect(
          `${REDIRECTS}?message=${encodeURIComponent("Redirect updated.")}`,
          303,
        )
      }
      if (action === "update") {
        await updateRedirect(ctx, id, readRule(form))
        return Astro.redirect(
          `${REDIRECTS}?message=${encodeURIComponent("Redirect updated.")}`,
          303,
        )
      }
      await createRedirect(ctx, readRule(form))
      return Astro.redirect(`${REDIRECTS}?message=${encodeURIComponent("Redirect created.")}`, 303)
    } catch (error) {
      if (!(error instanceof ServiceError)) throw error
      notice = {
        kind: "error",
        message: Object.values(error.fields ?? {})[0] ?? error.message,
      }
      Astro.response.status = error.status
    }
  }
  const search = Astro.url.searchParams.get("s")?.trim() ?? ""
  const [items, notFound] = await Promise.all([
    listRedirects(ctx, { search }),
    listNotFound(ctx, { search }),
  ])
  if (tab === "redirects" && Astro.url.searchParams.get("export") === "csv") {
    const cell = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`
    const lines = [
      ["source", "target", "code", "match", "category", "enabled", "hits"].join(","),
      ...items.map((row) =>
        [row.source, row.target, row.code, row.match, row.category, row.enabled, row.hits]
          .map(cell)
          .join(","),
      ),
    ]
    return new Response(`${lines.join("\n")}\n`, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": 'attachment; filename="redirects.csv"',
      },
    })
  }
  const editId = Astro.url.searchParams.get("edit")
  const sourceParam = Astro.url.searchParams.get("source")
  const editing = editId
    ? (items.find((item) => item.id === editId) ?? null)
    : sourceParam
      ? { source: sourceParam }
      : null
  if (!notice) {
    const message = Astro.url.searchParams.get("message")
    if (message) notice = { kind: "success", message }
  }
  return { admin, tab, items, notFound, editing, notice, search }
}

export const redirectLabels = {
  matches: {
    exact: msg("Exact match"),
    contains: msg("Contains"),
    startsWith: msg("Starts with"),
    endsWith: msg("Ends with"),
    regex: msg("Regular expression"),
  } as Record<string, string>,
}
