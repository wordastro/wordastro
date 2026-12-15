<script lang="ts">
// AI Builder chat (docs/09 AIB2/AIB3): user bubbles on the end side, plain assistant replies,
// the site summary card with "Create my site" / "No, update details", and the reply box.
import type { WaI18n } from "@wa/i18n"
import { AtSign, MapPin, Rows3, Type } from "@wa/icons/svelte"
import type { Component } from "svelte"
import type { BuilderPlan } from "./builder.ts"
import PromptBox from "./PromptBox.svelte"
import type { ChatMessage } from "./texts.ts"

interface Props {
  t: WaI18n["t"]
  chat: ChatMessage[]
  loading?: boolean
  /** Show the summary card (the assistant gathered the site details). */
  summary: boolean
  oncreate: () => void
  /** Live plan returned by the planner; `?view=summary` falls back to the sample details. */
  plan?: BuilderPlan | null
  onplan?: () => void
  /** True while the planner request runs. */
  planning?: boolean
  /** "No, update details" returns to the brief chat instead of only hiding the card. */
  onupdate?: () => void
  onsend?: (text: string) => void | Promise<void>
}

let {
  t,
  chat,
  loading = false,
  summary: shownSummary,
  oncreate,
  plan = null,
  onplan,
  planning = false,
  onupdate,
  onsend,
}: Props = $props()

const SAMPLE_DETAILS: [Component, string][] = [
  [Type, "Ridgeline Breakfast Burritos"],
  [
    AtSign,
    "A take-out breakfast spot in Telluride, Colorado with a small shop, wholesale accounts, and online orders.",
  ],
  [MapPin, "Telluride, Colorado"],
  [Rows3, "breakfast burritos"],
]

const details = $derived<[Component, string][]>(
  plan
    ? [
        [Type, plan.title],
        [AtSign, plan.tagline],
        ...(plan.location ? ([[MapPin, plan.location]] as [Component, string][]) : []),
        [Rows3, plan.sections.map((section) => section.heading).join(" · ")],
      ]
    : SAMPLE_DETAILS,
)
let summary = $state(shownSummary)
let reply = $state("")
let scroller = $state<HTMLElement>()
const hasUser = $derived(chat.some((message) => message.from === "user"))

$effect(() => {
  void chat.length
  void loading
  void summary
  if (scroller) scroller.scrollTo({ top: scroller.scrollHeight })
})

function send(text: string) {
  if (loading) return
  reply = ""
  void onsend?.(text)
}
</script>

<section class="flex min-h-0 flex-1 flex-col bg-card text-wa-control">
  <div bind:this={scroller} data-ai-scroll class="mx-auto flex w-full max-w-[700px] flex-1 flex-col gap-12 overflow-y-auto px-5 py-10 text-[16px] leading-[1.6]">
    {#each chat as message}
      {#if message.from === "user"}
        <p class="ms-auto max-w-[80%] rounded-2xl bg-primary/5 px-4 py-2.5">{message.text}</p>
      {:else}
        <p class="whitespace-pre-wrap">{message.text}</p>
      {/if}
    {/each}
    {#if loading}
      <p role="status" class="text-wa-table-cell">{t("Thinking…")}</p>
    {/if}
    {#if summary}
      <p>{t("Thanks! Here are the details we'll use to build your site.")}</p>
      <ul class="flex flex-col gap-6 rounded-2xl bg-primary/5 p-7">
        {#each details as [Icon, text]}
          <li class="flex items-start gap-4 text-[15px]"><Icon size={18} strokeWidth={1.5} class="mt-1 shrink-0" />{text}</li>
        {/each}
      </ul>
      <div class="flex flex-col items-center gap-3">
        <button type="button" class="h-12 w-full rounded-full text-[15px] font-medium hover:bg-primary/5 focus-visible:shadow-wa-focus" onclick={oncreate}>{t("Create my site")}</button>
        <button type="button" class="h-10 text-[15px] hover:text-primary" onclick={() => { if (onupdate) onupdate(); else summary = false }}>{t("No, update details")}</button>
      </div>
    {/if}
  </div>
  {#if !summary}
    <div class="mx-auto flex w-full max-w-[700px] flex-col gap-3 px-5 pb-8">
      {#if onplan && hasUser}
        <button
          type="button"
          disabled={planning || loading}
          class="h-11 w-full rounded-full border border-primary px-4 text-[15px] font-medium hover:bg-primary/5 focus-visible:shadow-wa-focus disabled:opacity-40"
          onclick={onplan}
        >{planning ? t("Planning your site…") : t("Create my site")}</button>
      {/if}
      <PromptBox {t} tone="light" bind:value={reply} placeholder={t("Reply…")} busy={loading} onsend={send} />
    </div>
  {/if}
</section>
