<script lang="ts">
// Home design revision history (docs/20 §7): lists snapshots and restores one via the API; the
// screen reloads afterward so the canvas and hidden design content match the restored tree.
import type { WaI18n } from "@wa/i18n"
import { RotateCw, X } from "@wa/icons/svelte"

interface Props {
  t: WaI18n["t"]
  locale: string
  revisions: {
    id: string
    kind: string
    summary: string
    authorName: string | null
    createdAt: string
  }[]
  onclose: () => void
}

let { t, locale, revisions, onclose }: Props = $props()
let busy = $state<string | null>(null)
let error = $state("")
const KIND: Record<string, string> = {
  manual: "Manual save",
  publish: "Published",
  restore: "Restored",
  autosave: "Autosave",
}

async function restore(id: string) {
  if (busy) return
  busy = id
  error = ""
  try {
    const response = await fetch(
      `/wa-api/site-design/revisions/${encodeURIComponent(id)}/restore`,
      {
        method: "POST",
        headers: { "content-type": "application/json", "X-WA-Request": "1" },
        body: "{}",
      },
    )
    const body = (await response.json().catch(() => null)) as {
      success?: boolean
      error?: { message?: string }
    } | null
    if (!response.ok || !body?.success) {
      error = body?.error?.message ?? t("Restore failed.")
      return
    }
    window.location.href = `${window.location.pathname}?done=restored`
  } catch {
    error = t("Restore failed.")
  } finally {
    busy = null
  }
}

const format = (iso: string) => {
  try {
    return new Date(iso).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" })
  } catch {
    return iso
  }
}
</script>

<div class="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-6">
  <div
    role="dialog"
    aria-modal="true"
    aria-label={t("Revision history")}
    class="flex max-h-[80vh] w-full max-w-[560px] flex-col gap-3 rounded-sm border border-wa-control bg-card p-4 text-admin text-wa-control shadow-lg"
  >
    <div class="flex items-center justify-between gap-3">
      <h2 class="font-semibold">{t("Revision history")}</h2>
      <button
        type="button"
        aria-label={t("Close")}
        class="flex size-7 items-center justify-center hover:text-primary focus-visible:shadow-wa-focus"
        onclick={onclose}
      ><X size={20} strokeWidth={1.5} /></button>
    </div>
    {#if error}<p role="alert" class="text-destructive">{error}</p>{/if}
    {#if revisions.length === 0}
      <p class="text-wa-table-cell">{t("No revisions yet.")}</p>
    {:else}
      <ul class="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto" data-site-revisions>
        {#each revisions.slice(0, 30) as revision (revision.id)}
          <li class="flex items-start gap-3 border-b border-wa-nav-tab pb-2 last:border-b-0">
            <div class="flex min-w-0 flex-1 flex-col gap-0.5">
              <span class="truncate font-medium">{revision.summary || t("Homepage")}</span>
              <span class="text-admin-xs text-wa-table-cell">
                {t(KIND[revision.kind] ?? revision.kind)} · {format(revision.createdAt)}{revision.authorName
                  ? ` · ${revision.authorName}`
                  : ""}
              </span>
            </div>
            <button
              type="button"
              aria-label={t("Restore this revision")}
              title={t("Restore this revision")}
              disabled={busy !== null}
              class="flex size-8 shrink-0 items-center justify-center rounded-xs border border-wa-control hover:text-primary focus-visible:shadow-wa-focus disabled:opacity-40"
              onclick={() => void restore(revision.id)}
            ><RotateCw size={18} strokeWidth={1.5} /></button>
          </li>
        {/each}
      </ul>
    {/if}
  </div>
</div>
