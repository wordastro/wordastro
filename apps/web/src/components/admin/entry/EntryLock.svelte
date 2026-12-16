<script lang="ts">
// Edit lock heartbeat and banner (docs/07 §4.8): acquires/refreshes the lock every 25 s, shows a
// banner with Take over/Preview while another user holds it, and releases it on page hide.
import { createI18n } from "@wa/i18n"
import { onMount } from "svelte"

interface Props {
  entryId: string | null
  initialLocked: boolean
  initialLockedBy: string
  previewUrl: string | null
  locale: string
}

let { entryId, initialLocked, initialLockedBy, previewUrl, locale }: Props = $props()
const { t } = createI18n(locale)
const template = t("{name} is editing this entry.", { name: "__NAME__" })
let locked = $state(initialLocked)
let lockedBy = $state(initialLockedBy)
let active = true
let timer: ReturnType<typeof setInterval> | undefined

async function acquire(stealNow = false) {
  if (!active || !entryId) return
  try {
    const response = await fetch(`/wa-api/entries/${encodeURIComponent(entryId)}/lock`, {
      method: "POST",
      headers: { "content-type": "application/json", "X-WA-Request": "1" },
      body: JSON.stringify({ steal: Boolean(stealNow) }),
    })
    if (response.ok) {
      locked = false
      return
    }
    const body = await response.json().catch(() => null)
    if (response.status === 409) {
      lockedBy = String(body?.error?.fields?.lockedBy ?? "")
      locked = true
    }
  } catch {
    // Offline: the next heartbeat retries.
  }
}

function release() {
  active = false
  if (timer) clearInterval(timer)
  if (!entryId) return
  void fetch(`/wa-api/entries/${encodeURIComponent(entryId)}/lock`, {
    method: "DELETE",
    keepalive: true,
    headers: { "content-type": "application/json", "X-WA-Request": "1" },
  })
}

onMount(() => {
  void acquire()
  timer = setInterval(() => void acquire(), 25_000)
  return () => {
    active = false
    if (timer) clearInterval(timer)
  }
})

const lockedText = $derived(template.replace("__NAME__", lockedBy || ""))
</script>

<svelte:window onpagehide={release} />

{#if entryId}
  <div data-edit-lock data-entry-id={entryId} data-locked-label={template} class="contents">
    <div
      data-lock-banner
      role="alert"
      hidden={!locked}
      class="sticky top-0 z-30 flex flex-wrap items-center gap-3 border-b border-wa-notice-error-border bg-wa-notice-error px-4 py-2 text-admin text-destructive"
    >
      <span data-lock-text class="flex-1">{lockedText}</span>
      <button
        type="button"
        data-lock-steal
        onclick={() => void acquire(true)}
        class="h-8 rounded-xs border border-wa-control bg-card px-2 font-medium hover:text-primary focus-visible:shadow-wa-focus"
      >
        {t("Take over")}
      </button>
      {#if previewUrl}
        <a
          href={previewUrl}
          target="_blank"
          rel="noopener"
          class="text-primary underline hover:no-underline focus-visible:shadow-wa-focus"
        >
          {t("Preview")}
        </a>
      {/if}
    </div>
  </div>
{/if}
