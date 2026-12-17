<script lang="ts">
// Live preview dialog (docs/18 §7): narrow widget areas editor on the start side, the site
// iframe on the end side. Unsaved areas are posted (debounced 500 ms) to get a `_preview` URL.

import { getEditorContext } from "@wa/editor/context.ts"
import Inserter from "@wa/editor/panels/Inserter.svelte"
import Dialog from "@wa/ui/svelte/dialog/Dialog.svelte"
import type { WidgetsState } from "./state.svelte.ts"
import WidgetArea from "./WidgetArea.svelte"

interface Props {
  editor: WidgetsState
  onclose: () => void
}
let { editor, onclose }: Props = $props()
const { t } = getEditorContext()
const open = true

type Device = "desktop" | "tablet" | "mobile"
const WIDTHS: Record<Device, string> = {
  desktop: "w-full",
  tablet: "w-[768px]",
  mobile: "w-[390px]",
}
const DEVICES: [Device, string][] = [
  ["desktop", "Desktop"],
  ["tablet", "Tablet"],
  ["mobile", "Mobile"],
]

let device = $state<Device>("desktop")
let previewUrl = $state<string | null>(null)
let previewError = $state(false)
let version = $state(0)
let sequence = 0

const previewSrc = $derived(
  previewUrl ? `${previewUrl}${previewUrl.includes("?") ? "&" : "?"}_wa_preview=${version}` : null,
)

$effect(() => {
  if (!open) {
    previewUrl = null
    previewError = false
    return
  }
  const body = JSON.stringify({
    areas: Object.fromEntries(editor.areas.map((area) => [area.name, area.store.blocks])),
  })
  const mine = ++sequence
  const timer = setTimeout(async () => {
    try {
      const response = await fetch("/wa-api/widget-areas/preview", {
        method: "POST",
        headers: { "content-type": "application/json", "X-WA-Request": "1" },
        body,
      })
      const payload = await response.json().catch(() => null)
      if (mine !== sequence) return
      if (!response.ok || !payload?.success || typeof payload.data?.url !== "string") {
        previewError = true
        return
      }
      previewError = false
      previewUrl = payload.data.url
      version += 1
    } catch {
      if (mine === sequence) previewError = true
    }
  }, 500)
  return () => clearTimeout(timer)
})
</script>

<Dialog
  {open}
  onopenchange={(next) => {
    if (!next) onclose()
  }}
  title={t("Live preview")}
  closeLabel={t("Close")}
  class="[&_[data-slot=dialog-content]]:inset-0 [&_[data-slot=dialog-content]]:h-dvh [&_[data-slot=dialog-content]]:w-screen [&_[data-slot=dialog-content]]:max-w-none [&_[data-slot=dialog-content]]:translate-x-0 [&_[data-slot=dialog-content]]:translate-y-0 [&_[data-slot=dialog-content]]:rounded-none [&_[data-slot=dialog-content]]:gap-0 [&_[data-slot=dialog-content]]:p-0 [&_[data-slot=dialog-content]]:grid-rows-[auto_1fr] [&_[data-slot=dialog-content]]:overflow-hidden [&_[data-slot=dialog-header]]:border-b [&_[data-slot=dialog-header]]:border-wa-nav-tab [&_[data-slot=dialog-header]]:px-4 [&_[data-slot=dialog-header]]:py-2"
>
  <div class="flex min-h-0 flex-1" data-widgets-preview>
    <div class="w-[340px] shrink-0 overflow-y-auto border-e border-wa-nav-tab bg-background p-3">
      {#if editor.left === "inserter"}
        <div class="mb-3 overflow-hidden rounded-md border border-wa-nav-tab bg-card">
          <Inserter
            onpick={(type, attrs) => editor.pick(type, attrs)}
            onclose={() => (editor.left = null)}
          />
        </div>
      {/if}
      <div class="flex flex-col gap-3">
        {#each editor.areas as area (area.name)}
          <WidgetArea
            area={area}
            store={area.store}
            expanded={Boolean(editor.expanded[area.name])}
            onselectarea={(name) => editor.selectArea(name)}
            onselect={(name, key) => editor.selectBlock(name, key)}
            onheader={(name) => editor.header(name)}
            onopen={(name, at) => editor.openInserterFor(name, at ?? null)}
          />
        {/each}
      </div>
    </div>
    <div class="flex min-w-0 flex-1 flex-col">
      <div
        role="group"
        aria-label={t("Preview")}
        class="flex h-12 shrink-0 items-center gap-1 border-b border-wa-nav-tab bg-card px-4"
      >
        {#each DEVICES as [value, label] (value)}
          <button
            type="button"
            aria-pressed={device === value}
            class="h-8 rounded-xs px-3 text-admin text-wa-control hover:text-primary focus-visible:shadow-wa-focus aria-pressed:bg-wa-control aria-pressed:text-white"
            onclick={() => (device = value)}
          >{t(label)}</button>
        {/each}
      </div>
      <div class="min-h-0 flex-1 overflow-auto bg-background p-4">
        {#if previewError}
          <p role="alert" class="text-admin text-destructive">
            {t("The preview could not be rendered.")}
          </p>
        {:else if previewSrc}
          <iframe
            src={previewSrc}
            title={t("Live preview")}
            class="mx-auto block h-full max-w-full bg-card {WIDTHS[device]}"
            data-widgets-preview-frame
          ></iframe>
        {:else}
          <p class="text-admin text-wa-table-cell">{t("Loading preview…")}</p>
        {/if}
      </div>
    </div>
  </div>
</Dialog>
