// Tools > Export / Erase Personal Data (docs/06 §10.7): add form, request list and its actions.
import type { ListState } from "@wa/admin/list-query"
import { readListState } from "@wa/admin/list-query"
import type { BulkAction, ListRow, ListTab } from "@wa/admin/list-types"
import {
  completePrivacyRequest,
  createPrivacyRequest,
  downloadPrivacyExport,
  listPrivacyRequests,
  loadPrivacyRequest,
  PRIVACY_STATUSES,
  type PrivacyKind,
  type PrivacyPage,
  privacyFileResponse,
  removePrivacyRequest,
  resendPrivacyRequest,
  runPrivacyRequest,
  type ServiceContext,
  ServiceError,
} from "@wa/core"
import { msg, type WaI18n } from "@wa/i18n"
import type { AstroGlobal } from "astro"
import config from "../../wa.config"
import { type AdminContext, requireAdmin } from "./admin"
import { rowOf, STATUS_LABELS } from "./privacy-rows"
import { TOOLS, type ToolsNotice } from "./tools-screen"

export const PRIVACY_PATHS: Record<PrivacyKind, string> = {
  export: `${TOOLS}/export-personal-data`,
  erase: `${TOOLS}/erase-personal-data`,
}

export interface PrivacyScreen {
  admin: AdminContext
  kind: PrivacyKind
  state: ListState
  page: PrivacyPage
  tabs: ListTab[]
  rows: ListRow[]
  bulkActions: BulkAction[]
  notice: ToolsNotice | null
  errors: Record<string, string>
}

/** The export file for one request, built first when it is missing. */
async function exportFile(ctx: ServiceContext, id: string, siteUrl: string): Promise<Response> {
  const request = await loadPrivacyRequest(ctx, id)
  if (!request.fileKey || request.status !== "completed") await runPrivacyRequest(ctx, id, siteUrl)
  return privacyFileResponse(await downloadPrivacyExport(ctx, id))
}

async function runOne(
  ctx: ServiceContext,
  kind: PrivacyKind,
  id: string,
  siteUrl: string,
  t: WaI18n["t"],
): Promise<ToolsNotice | Response> {
  if (kind === "export") return exportFile(ctx, id, siteUrl)
  const { erase } = await runPrivacyRequest(ctx, id, siteUrl)
  return {
    kind: "success",
    message: t("Personal data erased: {removed} items anonymised, {retained} kept.", {
      removed: erase?.removed ?? 0,
      retained: erase?.retained ?? 0,
    }),
  }
}

async function applyPost(
  ctx: ServiceContext,
  kind: PrivacyKind,
  form: FormData,
  siteUrl: string,
  t: WaI18n["t"],
): Promise<ToolsNotice | Response> {
  if (form.has("username_or_email")) {
    const { emailSent } = await createPrivacyRequest(
      ctx,
      {
        kind,
        username_or_email: String(form.get("username_or_email")),
        send_confirmation_email: form.get("send_confirmation_email") === "1",
      },
      siteUrl,
    )
    if (form.get("send_confirmation_email") === "1" && !emailSent) {
      return {
        kind: "error",
        message: msg("Request added, but the confirmation email could not be sent."),
      }
    }
    return { kind: "success", message: msg("Request added successfully.") }
  }
  const [rowAction, rowId] = String(form.get("row_action") ?? "").split(":")
  const ids = rowAction && rowId ? [rowId] : form.getAll("ids").map(String).filter(Boolean)
  const action = rowAction || String(form.get("action") ?? "")
  if (!action || ids.length === 0) {
    throw new ServiceError(
      422,
      "VALIDATION_ERROR",
      msg("Choose an action and at least one request."),
    )
  }
  let last: ToolsNotice | Response | null = null
  for (const id of ids) {
    if (action === "remove") await removePrivacyRequest(ctx, id)
    else if (action === "complete") await completePrivacyRequest(ctx, id)
    else if (action === "resend") {
      const { emailSent } = await resendPrivacyRequest(ctx, id, siteUrl)
      if (!emailSent)
        return { kind: "error", message: msg("The confirmation email could not be sent.") }
    } else if (action === "run") last = await runOne(ctx, kind, id, siteUrl, t)
    else
      throw new ServiceError(
        422,
        "VALIDATION_ERROR",
        msg("Choose an action and at least one request."),
      )
  }
  // One export downloads at once; several are built and wait for their Download links.
  if (last && (last instanceof Response ? ids.length === 1 : true)) return last
  return {
    kind: "success",
    message: t("{count, plural, one {# request updated.} other {# requests updated.}}", {
      count: ids.length,
    }),
  }
}

export async function loadPrivacy(
  Astro: AstroGlobal,
  kind: PrivacyKind,
): Promise<PrivacyScreen | Response> {
  const admin = await requireAdmin(Astro, "tools:privacy")
  if (admin instanceof Response) return admin
  const siteUrl = config.siteUrl ?? Astro.url.origin
  let notice: ToolsNotice | null = null
  let errors: Record<string, string> = {}
  if (Astro.request.method === "POST") {
    try {
      const outcome = await applyPost(
        admin.ctx,
        kind,
        await Astro.request.formData(),
        siteUrl,
        admin.i18n.t,
      )
      if (outcome instanceof Response) return outcome
      notice = outcome
    } catch (error) {
      if (!(error instanceof ServiceError)) throw error
      errors = error.fields ?? {}
      notice = { kind: "error", message: Object.values(errors)[0] ?? error.message }
      Astro.response.status = error.status
    }
  }
  const state = readListState(Astro.url.searchParams, [])
  const status = (PRIVACY_STATUSES as readonly string[]).includes(state.status)
    ? (state.status as (typeof PRIVACY_STATUSES)[number])
    : undefined
  const page = await listPrivacyRequests(admin.ctx, {
    kind,
    status,
    s: state.s || undefined,
    page: state.page,
  })
  const tabs: ListTab[] = [
    { key: "", label: msg("All"), count: page.counts.all },
    ...PRIVACY_STATUSES.map((key) => ({
      key,
      label: STATUS_LABELS[key] ?? key,
      count: page.counts[key],
    })),
  ]
  const bulkActions: BulkAction[] = [
    { value: "remove", label: msg("Remove request") },
    {
      value: "run",
      label: kind === "export" ? msg("Download personal data") : msg("Erase personal data"),
    },
    { value: "resend", label: msg("Re-send request") },
    { value: "complete", label: msg("Mark as completed") },
  ]
  const rows = page.items.map((item) => rowOf(item, admin))
  return { admin, kind, state, page, tabs, rows, bulkActions, notice, errors }
}
