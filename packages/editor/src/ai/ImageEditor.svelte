<script lang="ts">
// "Edit with AI" (docs/09 AIB9): edits a library image (or generates a replacement when the
// image is not from the library) with the configured provider and applies the result to the block.

import type { WaI18n } from "@wa/i18n"
import { ChevronDown, ExternalLink, Pencil, SquareMousePointer, X } from "@wa/icons/svelte"
import { chatErrorText } from "./chat.ts"
import { mediaIdFromUrl, requestImageEdit } from "./image.ts"
import PromptBox from "./PromptBox.svelte"

interface Props {
  t: WaI18n["t"]
  url: string
  alt: string
  onapply?: (url: string, alt: string) => void
  onclose: () => void
}

let { t, url, alt, onapply, onclose }: Props = $props()
let prompt = $state("")
let busy = $state(false)
let notice = $state<string | null>(null)
let result = $state<{ url: string; alt: string | null } | null>(null)
const mediaId = $derived(mediaIdFromUrl(url))
const action = "flex items-center gap-2 text-admin font-medium text-white disabled:text-white/50"

const CHIPS: { label: string; prompt: string }[] = [
  {
    label: "Draw annotation",
    prompt: "Add a subtle hand-drawn annotation highlighting the main subject of this image.",
  },
  {
    label: "Enhance image",
    prompt: "Enhance the image quality, lighting, colours and sharpness while keeping it natural.",
  },
  {
    label: "Brighten image",
    prompt: "Brighten the image naturally and recover shadow detail.",
  },
]

async function run(text: string) {
  const value = text.trim()
  if (!value || busy) return
  busy = true
  notice = null
  try {
    const item = await requestImageEdit({
      prompt: value,
      ...(mediaId ? { mediaId } : {}),
      ...(alt ? { alt } : {}),
    })
    result = { url: item.url, alt: item.alt }
  } catch (error) {
    notice = chatErrorText(error, t)
  } finally {
    busy = false
  }
}

function save() {
  if (!result) return
  onapply?.(result.url, result.alt ?? alt)
  onclose()
}
</script>

<div role="dialog" aria-modal="true" aria-label={t("AI Image Editor")} class="fixed inset-0 z-50 flex flex-col bg-wa-control text-white">
  <header class="flex h-[70px] shrink-0 items-center gap-6 border-b border-white/10 px-4">
    <h2 class="flex-1 text-[17px] font-semibold">{t("AI Image Editor")}</h2>
    <a href="/wa-admin/media" target="_blank" rel="noopener" class={action}><ExternalLink size={20} strokeWidth={1.5} />{t("Media Library")}</a>
    <button type="button" class={action} disabled title={t("Not configured")}><SquareMousePointer size={20} strokeWidth={1.5} />{t("Select")}</button>
    <button type="button" class={action} disabled title={t("Not configured")}><span class="rounded-xs bg-white px-1 text-[10px] font-bold text-wa-control">ALT</span>{t("Image Info")}</button>
    <button
      type="button"
      class="h-9 rounded-xs bg-primary px-3 text-admin font-medium text-primary-foreground disabled:opacity-60"
      disabled={!result || busy}
      onclick={save}
    >{t("Save & Apply")}</button>
    <button type="button" aria-label={t("Close")} class="hover:text-primary" onclick={onclose}><X size={24} /></button>
  </header>
  <div class="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-10">
    <img src={result?.url ?? url} alt={result?.alt ?? alt} class="max-h-full max-w-[min(60vw,560px)] object-contain" data-image-editor-preview />
    {#if result}
      <p role="status" class="text-admin text-white/80" data-image-editor-result>{t("Preview ready. Choose Save & Apply to replace the image in your design.")}</p>
    {/if}
  </div>
  <div class="mx-auto flex w-full max-w-[608px] shrink-0 flex-col gap-3 pb-6">
    <div class="flex flex-wrap gap-2">
      {#each CHIPS as chip (chip.label)}
        <button
          type="button"
          class="rounded-sm bg-white/10 px-3 py-1.5 text-admin hover:bg-white/15 disabled:opacity-50"
          disabled={busy}
          onclick={() => run(chip.prompt)}
        >{t(chip.label)}</button>
      {/each}
    </div>
    <PromptBox
      {t}
      bind:value={prompt}
      {busy}
      placeholder={t("Describe what you want to add, remove, or replace…")}
      onsend={(text) => {
        prompt = ""
        void run(text)
      }}
    />
    <div class="flex items-center justify-between">
      <button type="button" class="flex items-center gap-2 rounded-sm bg-white/10 px-3 py-1.5 text-admin" disabled title={t("Not configured")}><Pencil size={16} />{t("Style")}<ChevronDown size={16} /></button>
      {#if busy}
        <p role="status" class="text-admin text-white/80">{t("Generating image…")}</p>
      {:else if notice}
        <p role="status" class="text-admin text-white/80">{notice}</p>
      {/if}
    </div>
  </div>
</div>
