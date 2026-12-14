// Tools (docs/06 §10): Scheduled Actions list state and actions, Revisions setting and cleanup.
import type { ListState } from "@wa/admin/list-query"
import { readListState } from "@wa/admin/list-query"
import type { ListRow, ListTab } from "@wa/admin/list-types"
import {
  deleteJob,
  enqueueJob,
  JOB_STATUSES,
  type JobPage,
  listJobs,
  REVISIONS_KEEP_OPTION,
  retryJob,
  runJob,
  type ServiceContext,
  ServiceError,
  setOptions,
} from "@wa/core"
import { msg, type WaI18n } from "@wa/i18n"
import type { AstroGlobal } from "astro"
import config from "../../wa.config"
import { type AdminContext, requireAdmin } from "./admin"

export const TOOLS = "/wa-admin/tools"
export const SCHEDULED = `${TOOLS}/scheduled-actions`

/** Site Health input the platform does not know: the profile and the configured site URL. */
export const HEALTH_ENV = { profile: config.platform.kind, siteUrl: config.siteUrl }

export interface ToolsNotice {
  kind: "success" | "error"
  message: string
}

export interface JobsScreen {
  admin: AdminContext
  state: ListState
  page: JobPage
  tabs: ListTab[]
  rows: ListRow[]
  notice: ToolsNotice | null
}

const errorNotice = (error: ServiceError): ToolsNotice => ({
  kind: "error",
  message: Object.values(error.fields ?? {})[0] ?? error.message,
})

const STATUS_LABELS: Record<string, string> = {
  queued: msg("Queued"),
  running: msg("Running"),
  done: msg("Done"),
  failed: msg("Failed"),
}

const label = (status: string) =>
  STATUS_LABELS[status] ?? status.charAt(0).toUpperCase() + status.slice(1)

async function applyJobsPost(
  ctx: ServiceContext,
  form: FormData,
  t: WaI18n["t"],
): Promise<ToolsNotice> {
  const [action, rowId] = String(form.get("row_action") ?? "").split(":")
  if (action && rowId) {
    if (action === "run") {
      const job = await runJob(ctx, rowId)
      return job.status === "done"
        ? { kind: "success", message: t("Ran {hook}.", { hook: job.hook }) }
        : {
            kind: "error",
            message: t("{hook} failed: {error}", {
              hook: job.hook,
              error: job.lastError ?? t("unknown error"),
            }),
          }
    }
    if (action === "retry") {
      await retryJob(ctx, rowId)
      return { kind: "success", message: msg("The job is queued again.") }
    }
    if (action === "delete") {
      await deleteJob(ctx, rowId)
      return { kind: "success", message: msg("Job deleted.") }
    }
  }
  const ids = form.getAll("ids").map(String).filter(Boolean)
  if (form.get("action") === "delete" && ids.length > 0) {
    for (const id of ids) await deleteJob(ctx, id)
    return {
      kind: "success",
      message: t("{count, plural, one {# job deleted.} other {# jobs deleted.}}", {
        count: ids.length,
      }),
    }
  }
  throw new ServiceError(422, "VALIDATION_ERROR", msg("Choose an action and at least one job."))
}

export async function loadJobs(Astro: AstroGlobal): Promise<JobsScreen | Response> {
  const admin = await requireAdmin(Astro, "settings:manage")
  if (admin instanceof Response) return admin
  const state = readListState(Astro.url.searchParams, [])
  const { t, dateLocale } = admin.i18n
  const when = (iso: string) =>
    new Date(iso).toLocaleString(dateLocale, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC",
    })
  let notice: ToolsNotice | null = null
  if (Astro.request.method === "POST") {
    try {
      notice = await applyJobsPost(admin.ctx, await Astro.request.formData(), t)
    } catch (error) {
      if (!(error instanceof ServiceError)) throw error
      notice = errorNotice(error)
      Astro.response.status = error.status
    }
  }
  const status = (JOB_STATUSES as readonly string[]).includes(state.status)
    ? (state.status as (typeof JOB_STATUSES)[number])
    : undefined
  const page = await listJobs(admin.ctx, { status, s: state.s || undefined, page: state.page })
  const tabs: ListTab[] = [
    { key: "", label: msg("All"), count: page.counts.all },
    ...JOB_STATUSES.map((key) => ({ key, label: label(key), count: page.counts[key] })),
  ]
  const rows: ListRow[] = page.items.map((job) => ({
    id: job.id,
    title: job.hook,
    cells: {
      status: t(label(job.status)),
      run:
        job.status === "queued"
          ? t("Next: {date}", { date: when(job.scheduledAt) })
          : t("Last: {date}", { date: when(job.updatedAt) }),
      recurrence: job.recurrence ?? t("Non-repeating"),
      attempts: String(job.attempts),
      error: job.lastError ?? "",
    },
    actions: [
      ...(job.status === "running" ? [] : [{ label: msg("Run now"), submit: `run:${job.id}` }]),
      ...(job.status === "failed" ? [{ label: msg("Retry"), submit: `retry:${job.id}` }] : []),
      { label: msg("Delete"), submit: `delete:${job.id}`, destructive: true },
    ],
  }))
  return { admin, state, page, tabs, rows, notice }
}

/** Saves `site:revisions_keep` or runs the cleanup job; returns the notice and field errors. */
export async function applyRevisionsPost(
  ctx: ServiceContext,
  form: FormData,
): Promise<{ notice: ToolsNotice; errors: Record<string, string> }> {
  if (form.get("cleanup") === "1") {
    // shortcut: the `jobs` table has no background worker yet, so the queued job runs at once
    // through the runner; a scheduler tick will pick queued jobs up later.
    const job = await runJob(ctx, (await enqueueJob(ctx, "revisions_cleanup")).id)
    return job.status === "done"
      ? { notice: { kind: "success", message: msg("Old revisions cleaned up.") }, errors: {} }
      : { notice: { kind: "error", message: job.lastError ?? msg("Cleanup failed.") }, errors: {} }
  }
  const raw = String(form.get("revisions_keep") ?? "").trim()
  const keep = Number(raw)
  if (!/^\d{1,6}$/.test(raw) || !Number.isInteger(keep)) {
    const message = msg("Enter a whole number (0 keeps every revision).")
    return {
      notice: { kind: "error", message: msg("Settings were not saved.") },
      errors: { revisions_keep: message },
    }
  }
  await setOptions(ctx, { [REVISIONS_KEEP_OPTION]: keep })
  return { notice: { kind: "success", message: msg("Settings saved.") }, errors: {} }
}
