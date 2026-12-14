<script lang="ts">
// "Replace" on an image or cover (docs/09 AIB8): media library, upload, sources that need a
// provider (disabled until one is configured), reset to the pattern image, and the current URL.

import { type BlockNode, isSafeHref } from "@wa/blocks"
import { Camera, Copy, Globe, Images, Pencil, Smartphone, Sparkles, Upload } from "@wa/icons/svelte"
import type { Component } from "svelte"
import { FIELD, getEditorContext } from "../context.ts"
import { closeOnBackdrop } from "../dialog.ts"
import MediaTab from "../panels/MediaTab.svelte"

let { node, pattern }: { node: BlockNode; pattern: BlockNode[] } = $props()
const { store, t } = getEditorContext()
let open = $state(false)
/** Near the end of the canvas the menu opens towards the start side, so it stays on screen. */
let towardsStart = $state(false)
let editing = $state(false)
let error = $state("")
let dialog = $state<HTMLDialogElement>()
let file = $state<HTMLInputElement>()
const url = $derived(String(node.attrs.url ?? ""))
let draft = $state("")

const find = (blocks: BlockNode[], key: string): BlockNode | null => {
  for (const block of blocks) {
    const hit = block._key === key ? block : find(block.children ?? [], key)
    if (hit) return hit
  }
  return null
}
const original = $derived(find(pattern, node._key)?.attrs.url as string | undefined)

/** Sets the new image; size and media id follow the source, the cover keeps its own attrs. */
function apply(attrs: Record<string, unknown>) {
  const { mediaId, url: next, alt, width, height } = attrs
  const media = { mediaId: mediaId || undefined, url: next }
  store.setAttrs(
    node._key,
    node._type === "core/image" ? { ...media, alt: alt ?? node.attrs.alt, width, height } : media,
  )
  open = false
  dialog?.close()
}

async function upload() {
  const chosen = file?.files?.[0]
  if (!chosen) return
  error = ""
  const body = new FormData()
  body.set("file", chosen)
  const response = await fetch("/wa-api/media", {
    method: "POST",
    body,
    headers: { "X-WA-Request": "1" },
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result?.data) {
    error = result?.error?.message ?? t("Upload failed.")
    return
  }
  apply({ ...result.data, mediaId: result.data.id })
}

function saveUrl(event: Event) {
  event.preventDefault()
  if (!isSafeHref(draft.trim())) {
    error = t("Only http(s) or relative links")
    return
  }
  apply({ url: draft.trim() })
  editing = false
}

const unavailable: [string, Component][] = [
  [t("Your Phone"), Smartphone],
  [t("Generate Image"), Sparkles],
]
const external: [string, Component][] = [
  [t("Google Photos"), Images],
  [t("Pexels free photos"), Camera],
  [t("Openverse"), Globe],
]
const row =
  "flex h-[34px] items-center justify-between gap-6 rounded-xs px-3 text-start hover:text-primary focus-visible:shadow-wa-focus disabled:text-wa-table-cell disabled:hover:text-wa-table-cell"
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="relative flex" onfocusout={(event) => {
  if (!event.currentTarget.contains(event.relatedTarget as Node | null) && !dialog?.open) open = false
}} onkeydown={(event) => event.key === "Escape" && (open = false)}>
  <button type="button" aria-haspopup="menu" aria-expanded={open} class="flex h-12 items-center px-3 hover:text-primary focus-visible:shadow-wa-focus aria-expanded:text-primary" onclick={(event) => {
    const rect = event.currentTarget.getBoundingClientRect()
    const fromStart = getComputedStyle(document.documentElement).direction === "rtl" ? innerWidth - rect.right : rect.left
    towardsStart = fromStart + 352 > document.documentElement.clientWidth
    open = !open
  }}>{t("Replace")}</button>
  {#if open}
    <div role="menu" aria-label={t("Replace")} class="absolute top-full z-50 mt-px {towardsStart ? 'end-0' : 'start-0'} flex w-[352px] flex-col border border-wa-control bg-card p-2 text-admin text-wa-control shadow-md">
      <button type="button" role="menuitem" class={row} onclick={() => dialog?.showModal()}>{t("Open Media Library")}<Images size={20} strokeWidth={1.5} /></button>
      <button type="button" role="menuitem" class={row} onclick={() => file?.click()}>{t("Upload")}<Upload size={20} strokeWidth={1.5} /></button>
      {#each unavailable as [label, Icon]}
        <button type="button" role="menuitem" class={row} disabled title={t("Not configured")}>{label}<Icon size={20} strokeWidth={1.5} /></button>
      {/each}
      <hr class="-mx-2 my-2 border-wa-nav-tab" />
      {#each external as [label, Icon]}
        <button type="button" role="menuitem" class={row} disabled title={t("Not configured")}>{label}<Icon size={20} strokeWidth={1.5} /></button>
      {/each}
      <button type="button" role="menuitem" class={row} disabled={!original || original === url} onclick={() => original && apply({ url: original })}>{t("Reset")}</button>
      <hr class="-mx-2 my-2 border-wa-nav-tab" />
      <div class="flex flex-col gap-2 px-3 pb-1">
        <span>{t("Current media URL:")}</span>
        {#if editing}
          <form class="flex gap-2" onsubmit={saveUrl}>
            <input class={FIELD} aria-label={t("Image URL")} bind:value={draft} />
            <button type="submit" class="px-2 font-medium text-primary">{t("Apply")}</button>
          </form>
        {:else}
          <div class="flex items-center gap-3">
            <Globe size={20} strokeWidth={1.5} />
            <a href={url} target="_blank" rel="noopener" class="min-w-0 flex-1 truncate text-primary">{url}</a>
            <button type="button" aria-label={t("Edit")} class="hover:text-primary" onclick={() => ((draft = url), (editing = true))}><Pencil size={18} strokeWidth={1.5} /></button>
            <button type="button" aria-label={t("Copy")} class="hover:text-primary" onclick={() => navigator.clipboard?.writeText(new URL(url, location.href).href)}><Copy size={18} strokeWidth={1.5} /></button>
          </div>
        {/if}
        {#if error}<p role="alert" class="text-destructive">{error}</p>{/if}
      </div>
    </div>
  {/if}
  <input bind:this={file} type="file" accept="image/*" class="hidden" aria-label={t("Upload")} onchange={upload} />
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
  <dialog onclick={closeOnBackdrop} bind:this={dialog} aria-label={t("Media Library")} class="m-auto flex-col rounded-sm border border-wa-control bg-card p-0 text-admin text-wa-control backdrop:bg-black/50 open:flex">
    <div class="flex h-[60px] items-center justify-between border-b border-wa-nav-tab px-4">
      <h2 class="font-semibold">{t("Media Library")}</h2>
      <button type="button" class="hover:text-primary" onclick={() => dialog?.close()}>{t("Close")}</button>
    </div>
    <div class="flex max-h-[70vh] w-[520px] flex-col"><MediaTab onpick={(_type, attrs) => apply(attrs ?? {})} /></div>
  </dialog>
</div>
