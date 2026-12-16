<script lang="ts">
// Post tab revisions panel (docs/07 §4.8): newest snapshots with View/Compare/Restore actions
// that call the revisions API and reload the edit screen with the restored snapshot.
import { createI18n } from "@wa/i18n"
import { tick } from "svelte"

interface RevisionRow {
  id: string
  kind: string
  title: string | null
  authorName: string | null
  createdAt: string
}

interface Props {
  locale: string
  dateLocale: string
  entryId: string | null
  entryVersion: number
  revisions: RevisionRow[]
}

interface PreviewState {
  title: string
  meta: string
  excerpt: string
  content: string
}

interface DiffState {
  meta: string
  lines: { kind: "same" | "add" | "remove"; text: string }[]
}

let { locale, dateLocale, entryId, entryVersion, revisions }: Props = $props()
const { t } = createI18n(locale)
let preview = $state<PreviewState | null>(null)
let diff = $state<DiffState | null>(null)
let status = $state("")
let busyView = $state<string | null>(null)
let busyCompare = $state<string | null>(null)
let busyRestore = $state<string | null>(null)
let previewPanel = $state<HTMLDivElement | undefined>()

function formatRevisionDate(iso: string) {
  return new Intl.DateTimeFormat(dateLocale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(new Date(iso))
}

function kindLabel(kind: string) {
  const labels: Record<string, string> = {
    manual: t("Manual save"),
    publish: t("Published"),
    autosave: t("Autosave"),
    restore: t("Restored"),
  }
  return labels[kind] ?? kind
}

function blockText(node: unknown): string {
  if (!node || typeof node !== "object") return ""
  const value = node as {
    attrs?: { text?: { spans?: { text?: string }[] } }
    children?: unknown[]
  }
  const own = (value.attrs?.text?.spans ?? []).map((span) => span.text ?? "").join("")
  const children = (value.children ?? []).map(blockText).filter(Boolean).join("\n")
  return [own, children].filter(Boolean).join("\n")
}

function previewText(content: unknown, format: string): string {
  if (typeof content === "string") return content
  if (Array.isArray(content)) {
    if (format === "blocks") {
      const text = content.map(blockText).filter(Boolean).join("\n\n")
      if (text.trim()) return text
    }
    return JSON.stringify(content, null, 2)
  }
  return content === null || content === undefined ? "" : JSON.stringify(content, null, 2)
}

async function showPreview(revisionId: string) {
  if (!entryId) return
  busyView = revisionId
  status = ""
  try {
    const response = await fetch(
      `/wa-api/entries/${encodeURIComponent(entryId)}/revisions/${encodeURIComponent(revisionId)}`,
    )
    const body = await response.json().catch(() => null)
    if (!response.ok || !body?.success) {
      status = body?.error?.message ?? t("Could not load the revision.")
      return
    }
    const revision = body.data as {
      title?: string | null
      excerpt?: string | null
      kind?: string
      createdAt?: string
      contentFormat?: string
      content?: unknown
    }
    const when = revision.createdAt ? new Date(revision.createdAt).toLocaleString() : ""
    preview = {
      title: revision.title || t("(no title)"),
      meta: [revision.kind ?? "", when].filter(Boolean).join(" · "),
      excerpt: revision.excerpt?.trim() ?? "",
      content: previewText(revision.content, revision.contentFormat ?? ""),
    }
    await tick()
    previewPanel?.scrollIntoView({ block: "nearest" })
  } catch {
    status = t("Could not load the revision.")
  } finally {
    busyView = null
  }
}

async function showDiff(revisionId: string) {
  if (!entryId) return
  busyCompare = revisionId
  status = ""
  try {
    const response = await fetch(
      `/wa-api/entries/${encodeURIComponent(entryId)}/revisions/${encodeURIComponent(revisionId)}/diff`,
    )
    const body = await response.json().catch(() => null)
    if (!response.ok || !body?.success) {
      status = body?.error?.message ?? t("Compare failed.")
      return
    }
    const result = body.data as {
      added: number
      removed: number
      lines: { kind: "same" | "add" | "remove"; text: string }[]
    }
    diff = {
      meta: `+${result.added} / -${result.removed}`,
      lines: result.lines,
    }
  } catch {
    status = t("Compare failed.")
  } finally {
    busyCompare = null
  }
}

async function restore(revisionId: string) {
  if (!entryId) return
  busyRestore = revisionId
  status = ""
  try {
    const response = await fetch(
      `/wa-api/entries/${encodeURIComponent(entryId)}/revisions/${encodeURIComponent(revisionId)}/restore`,
      {
        method: "POST",
        headers: { "content-type": "application/json", "X-WA-Request": "1" },
        body: JSON.stringify(Number.isInteger(entryVersion) ? { version: entryVersion } : {}),
      },
    )
    const body = await response.json().catch(() => null)
    if (!response.ok || !body?.success) {
      status = body?.error?.message ?? t("Restore failed.")
      busyRestore = null
      return
    }
    const restored = new URLSearchParams(window.location.search)
    restored.set("message", "restored")
    window.location.href = `${window.location.pathname}?${restored.toString()}`
  } catch {
    status = t("Restore failed.")
    busyRestore = null
  }
}
</script>

{#if entryId}
  <details class="border-b border-wa-nav-tab p-4 text-admin" data-revisions>
    <summary class="cursor-pointer font-semibold">{t("Revisions")} ({revisions.length})</summary>
    {#if revisions.length === 0}
      <p class="mt-2 text-wa-table-cell">{t("No revisions yet.")}</p>
    {:else}
      <ul class="mt-3 flex max-h-72 flex-col gap-2 overflow-y-auto">
        {#each revisions.slice(0, 25) as revision (revision.id)}
          <li class="flex items-start gap-2" data-revision={revision.id}>
            <div class="flex min-w-0 flex-1 flex-col gap-0.5">
              <span class="truncate">{revision.title || t("(no title)")}</span>
              <span class="text-admin-xs text-wa-table-cell">
                {kindLabel(revision.kind)} · {formatRevisionDate(revision.createdAt)}
                {revision.authorName ? ` · ${revision.authorName}` : ""}
              </span>
            </div>
            <button
              type="button"
              data-view-revision={revision.id}
              data-entry-id={entryId}
              disabled={busyView === revision.id}
              onclick={() => void showPreview(revision.id)}
              class="h-7 shrink-0 rounded-xs border border-wa-control px-2 font-medium hover:text-primary focus-visible:shadow-wa-focus disabled:opacity-40"
            >
              {t("View")}
            </button>
            <button
              type="button"
              data-compare-revision={revision.id}
              data-entry-id={entryId}
              disabled={busyCompare === revision.id}
              onclick={() => void showDiff(revision.id)}
              class="h-7 shrink-0 rounded-xs border border-wa-control px-2 font-medium hover:text-primary focus-visible:shadow-wa-focus disabled:opacity-40"
            >
              {t("Compare")}
            </button>
            <button
              type="button"
              data-restore-revision={revision.id}
              data-entry-id={entryId}
              data-version={String(entryVersion)}
              disabled={busyRestore === revision.id}
              onclick={() => void restore(revision.id)}
              class="h-7 shrink-0 rounded-xs border border-wa-control px-2 font-medium hover:text-primary focus-visible:shadow-wa-focus disabled:opacity-40"
            >
              {t("Restore")}
            </button>
          </li>
        {/each}
      </ul>
    {/if}
    <div
      bind:this={previewPanel}
      data-revision-preview
      hidden={!preview}
      class="mt-3 flex flex-col gap-2 rounded-xs border border-wa-nav-tab bg-background p-3"
    >
      <div class="flex items-start justify-between gap-2">
        <div class="flex min-w-0 flex-col gap-0.5">
          <strong class="truncate" data-preview-title>{preview?.title ?? ""}</strong>
          <span class="text-admin-xs text-wa-table-cell" data-preview-meta>{preview?.meta ?? ""}</span>
        </div>
        <button
          type="button"
          data-close-revision-preview
          onclick={() => (preview = null)}
          class="h-7 shrink-0 rounded-xs border border-wa-control px-2 font-medium hover:text-primary focus-visible:shadow-wa-focus"
        >{t("Close")}</button>
      </div>
      <p class="text-admin text-wa-table-cell" data-preview-excerpt hidden={!preview?.excerpt}>
        {preview?.excerpt ?? ""}
      </p>
      <pre class="max-h-72 overflow-auto whitespace-pre-wrap break-words font-mono text-admin-xs" data-preview-content>{preview?.content ?? ""}</pre>
    </div>
    <div
      data-revision-diff
      hidden={!diff}
      class="mt-3 flex flex-col gap-2 rounded-xs border border-wa-nav-tab bg-background p-3"
    >
      <div class="flex items-start justify-between gap-2">
        <div class="flex min-w-0 flex-col gap-0.5">
          <strong>{t("Compare with current")}</strong>
          <span class="text-admin-xs text-wa-table-cell" data-diff-meta>{diff?.meta ?? ""}</span>
        </div>
        <button
          type="button"
          data-close-revision-diff
          onclick={() => (diff = null)}
          class="h-7 shrink-0 rounded-xs border border-wa-control px-2 font-medium hover:text-primary focus-visible:shadow-wa-focus"
        >{t("Close")}</button>
      </div>
      <div
        class="flex max-h-72 flex-col overflow-auto font-mono text-admin-xs [&>div]:whitespace-pre-wrap [&>div]:break-words"
        data-diff-lines
      >
        {#each diff?.lines ?? [] as line}
          <div
            class={line.kind === "add"
              ? "bg-wa-notice-success text-wa-table-cell"
              : line.kind === "remove"
                ? "bg-wa-notice-error text-wa-table-cell"
                : "text-wa-table-cell"}
          >{`${line.kind === "add" ? "+" : line.kind === "remove" ? "-" : " "} ${line.text}`}</div>
        {/each}
      </div>
    </div>
    <p data-revision-status role="status" class="mt-2 text-admin-xs text-destructive">{status}</p>
  </details>
{/if}
