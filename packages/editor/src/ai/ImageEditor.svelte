<script lang="ts">
// "Edit with AI" (docs/09 AIB9): the full-screen AI image editor shell. Every action needs an
// image provider, so they stay disabled with the notice until one is configured.

import type { WaI18n } from "@wa/i18n"
import { ChevronDown, ExternalLink, Pencil, SquareMousePointer, X } from "@wa/icons/svelte"
import PromptBox from "./PromptBox.svelte"
import { NO_PROVIDER } from "./texts.ts"

let { t, url, alt, onclose }: { t: WaI18n["t"]; url: string; alt: string; onclose: () => void } =
  $props()
let prompt = $state("")
let notice = $state(false)
const action = "flex items-center gap-2 text-admin font-medium text-white disabled:text-white/50"
</script>

<div role="dialog" aria-modal="true" aria-label={t("AI Image Editor")} class="fixed inset-0 z-50 flex flex-col bg-wa-control text-white">
  <header class="flex h-[70px] shrink-0 items-center gap-6 border-b border-white/10 px-4">
    <h2 class="flex-1 text-[17px] font-semibold">{t("AI Image Editor")}</h2>
    <a href="/wa-admin/media" target="_blank" rel="noopener" class={action}><ExternalLink size={20} strokeWidth={1.5} />{t("Media Library")}</a>
    <button type="button" class={action} disabled title={t("Not configured")}><SquareMousePointer size={20} strokeWidth={1.5} />{t("Select")}</button>
    <button type="button" class={action} disabled title={t("Not configured")}><span class="rounded-xs bg-white px-1 text-[10px] font-bold text-wa-control">ALT</span>{t("Image Info")}</button>
    <button type="button" class="h-9 rounded-xs bg-primary px-3 text-admin font-medium opacity-60" disabled>{t("Save & Apply")}</button>
    <button type="button" aria-label={t("Close")} class="hover:text-primary" onclick={onclose}><X size={24} /></button>
  </header>
  <div class="flex min-h-0 flex-1 items-center justify-center p-10">
    <img src={url} {alt} class="max-h-full max-w-[min(60vw,560px)] object-contain" />
  </div>
  <div class="mx-auto flex w-full max-w-[608px] shrink-0 flex-col gap-3 pb-6">
    <div class="flex gap-2">
      {#each [t("Draw annotation"), t("Enhance image"), t("Brighten image")] as chip}
        <button type="button" class="rounded-sm bg-white/10 px-3 py-1.5 text-admin hover:bg-white/15" onclick={() => (notice = true)}>{chip}</button>
      {/each}
    </div>
    <PromptBox {t} bind:value={prompt} placeholder={t("Describe what you want to add, remove, or replace…")} onsend={() => (notice = true)} />
    <div class="flex items-center justify-between">
      <button type="button" class="flex items-center gap-2 rounded-sm bg-white/10 px-3 py-1.5 text-admin" disabled title={t("Not configured")}><Pencil size={16} />{t("Style")}<ChevronDown size={16} /></button>
      {#if notice}<p role="status" class="text-admin text-white/80">{t(NO_PROVIDER)}</p>{/if}
    </div>
  </div>
</div>
