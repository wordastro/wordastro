<script lang="ts">
// The AI prompt box (docs/09 AIB1, AIB6, AIB8): optional context chip ("Cover ×"), the text,
// "+" for more context and the round send button, enabled once there is text.

import type { WaI18n } from "@wa/i18n"
import { ArrowUp, Plus, Sparkles, X } from "@wa/icons/svelte"
import type { Component } from "svelte"

interface Props {
  t: WaI18n["t"]
  value: string
  placeholder: string
  /** "dark" in the editor's AI panel, "light" on the AI Builder start screen. */
  tone?: "dark" | "light"
  chip?: { label: string; icon: Component } | null
  /** Waiting for a reply: keep the prompt text but disable sending. */
  busy?: boolean
  onclearchip?: () => void
  onsend: (text: string) => void
}

let {
  t,
  value = $bindable(),
  placeholder,
  tone = "dark",
  chip = null,
  busy = false,
  onclearchip,
  onsend,
}: Props = $props()
const dark = $derived(tone === "dark")

function send(event?: Event) {
  event?.preventDefault()
  const text = value.trim()
  if (text && !busy) onsend(text)
}
</script>

<div class="flex flex-col gap-3 rounded-2xl border p-4 {dark ? 'border-white/15 bg-white/5 text-white' : 'border-primary/20 bg-card text-wa-control shadow-lg'}">
  {#if chip}
    <span class="flex w-max items-center gap-2 rounded-sm border px-2 py-1 text-admin {dark ? 'border-white/20' : 'border-wa-nav-tab'}">
      <chip.icon size={16} strokeWidth={1.5} />{chip.label}
      <button type="button" aria-label={t("Remove context")} class="hover:text-primary" onclick={onclearchip}><X size={16} /></button>
    </span>
  {/if}
  <div class="flex items-start gap-3">
    {#if !dark}<Sparkles size={22} strokeWidth={1.5} class="mt-0.5 shrink-0 text-primary" />{/if}
    <textarea
      rows={dark ? 2 : 3}
      aria-label={placeholder}
      {placeholder}
      class="field-sizing-content min-h-12 flex-1 resize-none bg-transparent outline-none {dark ? 'text-[15px] placeholder:text-white/50' : 'text-[17px] leading-[1.6] placeholder:text-wa-table-cell'}"
      bind:value
      onkeydown={(event) => event.key === "Enter" && !event.shiftKey && send(event)}
    ></textarea>
  </div>
  <div class="flex items-center justify-between">
    {#if dark}
      <button type="button" aria-label={t("Add context")} title={t("Not configured")} disabled class="text-white/60"><Plus size={22} strokeWidth={1.5} /></button>
    {:else}
      <span></span>
    {/if}
    <button
      type="button"
      aria-label={t("Send")}
      disabled={!value.trim() || busy}
      class="flex size-10 items-center justify-center rounded-full bg-primary text-primary-foreground focus-visible:shadow-wa-focus disabled:opacity-40"
      onclick={send}
    >
      <ArrowUp size={22} />
    </button>
  </div>
</div>
