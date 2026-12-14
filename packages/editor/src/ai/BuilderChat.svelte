<script lang="ts">
// AI Builder chat (docs/09 AIB2/AIB3): user bubbles on the end side, plain assistant replies,
// the site summary card with "Create my site" / "No, update details", and the reply box.

import type { WaI18n } from "@wa/i18n"
import { AtSign, MapPin, Rows3, Type } from "@wa/icons/svelte"
import type { Component } from "svelte"
import PromptBox from "./PromptBox.svelte"
import { type ChatMessage, NO_PROVIDER } from "./texts.ts"

interface Props {
  t: WaI18n["t"]
  chat: ChatMessage[]
  /** Show the summary card (the assistant gathered the site details). */
  summary: boolean
  /** Open with the reference sample conversation instead of `chat` (layout preview). */
  sample: boolean
  oncreate: () => void
}

let { t, chat: initial, summary, sample, oncreate }: Props = $props()

// Sample site details from the reference flow; a provider fills these in later.
const SAMPLE: ChatMessage[] = [
  {
    from: "user",
    text: "Make a website for Ridgeline Breakfast Burritos: a take-out breakfast spot with a small shop, some wholesale accounts, and online orders.",
  },
  {
    from: "assistant",
    text: "What site title should appear in your website's browser tab and search results: “Ridgeline Breakfast Burritos” or another title?",
  },
  { from: "user", text: "you nailed it, let's go" },
]
const DETAILS: [Component, string][] = [
  [Type, "Ridgeline Breakfast Burritos"],
  [
    AtSign,
    "A take-out breakfast spot in Telluride, Colorado with a small shop, wholesale accounts, and online orders.",
  ],
  [MapPin, "Telluride, Colorado"],
  [Rows3, "breakfast burritos"],
]

// svelte-ignore state_referenced_locally
let chat = $state(sample ? SAMPLE : initial)
let reply = $state("")

function send(text: string) {
  chat = [...chat, { from: "user", text }, { from: "assistant", text: t(NO_PROVIDER) }]
  reply = ""
}
</script>

<section class="flex min-h-0 flex-1 flex-col bg-card text-wa-control">
  <div class="mx-auto flex w-full max-w-[700px] flex-1 flex-col gap-12 overflow-y-auto px-5 py-10 text-[16px] leading-[1.6]">
    {#each chat as message}
      {#if message.from === "user"}
        <p class="ms-auto max-w-[80%] rounded-2xl bg-primary/5 px-4 py-2.5">{message.text}</p>
      {:else}
        <p role={message.text === t(NO_PROVIDER) ? "status" : undefined}>{message.text}</p>
      {/if}
    {/each}
    {#if summary}
      <p>{t("Thanks! Here are the details we'll use to build your site.")}</p>
      <ul class="flex flex-col gap-6 rounded-2xl bg-primary/5 p-7">
        {#each DETAILS as [Icon, text]}
          <li class="flex items-start gap-4 text-[15px]"><Icon size={18} strokeWidth={1.5} class="mt-1 shrink-0" />{text}</li>
        {/each}
      </ul>
      <div class="flex flex-col items-center gap-3">
        <button type="button" class="h-12 w-full rounded-full text-[15px] font-medium hover:bg-primary/5 focus-visible:shadow-wa-focus" onclick={oncreate}>{t("Create my site")}</button>
        <button type="button" class="h-10 text-[15px] hover:text-primary" onclick={() => (summary = false)}>{t("No, update details")}</button>
      </div>
    {/if}
  </div>
  {#if !summary}
    <div class="mx-auto w-full max-w-[700px] px-5 pb-8">
      <PromptBox {t} tone="light" bind:value={reply} placeholder={t("Reply…")} onsend={send} />
    </div>
  {/if}
</section>
