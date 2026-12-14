// Rows of the personal data request list: status, requested date, next step and row actions.
import type { ListRow, RowAction } from "@wa/admin/list-types"
import type { PrivacyKind, PrivacyRequestView } from "@wa/core"
import { msg } from "@wa/i18n"
import type { AdminContext } from "./admin"

export const STATUS_LABELS: Record<string, string> = {
  pending: msg("Pending"),
  confirmed: msg("Confirmed"),
  completed: msg("Completed"),
  failed: msg("Failed"),
}

export const RUN_LABELS: Record<PrivacyKind, string> = {
  export: msg("Download personal data"),
  erase: msg("Erase personal data"),
}

export function rowOf(item: PrivacyRequestView, admin: AdminContext): ListRow {
  const { t, dateLocale } = admin.i18n
  const open = item.status !== "completed"
  const runnable = item.status !== "pending" && (item.kind === "export" || open)
  const actions: RowAction[] = [
    ...(item.status === "pending"
      ? [{ label: msg("Re-send request"), submit: `resend:${item.id}` }]
      : []),
    ...(runnable ? [{ label: RUN_LABELS[item.kind], submit: `run:${item.id}` }] : []),
    ...(open ? [{ label: msg("Mark as completed"), submit: `complete:${item.id}` }] : []),
    { label: msg("Remove request"), submit: `remove:${item.id}`, destructive: true },
  ]
  const next = {
    pending: msg("Waiting for confirmation"),
    confirmed: RUN_LABELS[item.kind],
    completed: item.kind === "export" ? msg("Download personal data") : msg("Done"),
    failed: msg("Retry the request"),
  }[item.status]
  const requested = new Date(item.createdAt).toLocaleString(dateLocale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  })
  return {
    id: item.id,
    title: item.email,
    cells: { status: t(STATUS_LABELS[item.status] ?? item.status), requested, next: t(next) },
    actions,
  }
}
