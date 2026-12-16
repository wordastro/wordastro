<script lang="ts">
// AI Builder start screen: the segmented build/feature switch, the prompt box and starters.
import type { WaI18n } from "@wa/i18n"
import { onMount } from "svelte"
import { type AgentConversationSummary, listConversations } from "./agent.ts"
import PromptBox from "./PromptBox.svelte"
import { FEATURE_STARTERS, STARTERS } from "./texts.ts"

interface Props {
  t: WaI18n["t"]
  onsend: (text: string, mode: "build" | "feature") => void
  /** Opens a past feature conversation in the feature view. */
  onopenconversation?: (id: string) => void
}

let { t, onsend, onopenconversation }: Props = $props()
let mode = $state<"build" | "feature">("build")
let prompt = $state("")
let recent = $state<AgentConversationSummary[]>([])
const feature = $derived(mode === "feature")
const starters = $derived(feature ? FEATURE_STARTERS : STARTERS)

onMount(() => {
  void listConversations()
    .then((items) => {
      recent = items.slice(0, 5)
    })
    .catch(() => {
      recent = []
    })
})

function send(text: string) {
  onsend(text, mode)
  prompt = ""
}
</script>

<section class="flex flex-1 flex-col items-center overflow-y-auto bg-card px-6 pt-20 pb-12 text-wa-control">
  <p class="text-admin tracking-[0.08em] uppercase">{t("AI website builder")}</p>
  <h1 class="mt-8 max-w-[600px] text-center font-serif text-[64px] leading-[1.25]">{t("Build your site in minutes with AI")}</h1>
  <p class="mt-10 text-[21px]">{t("Create a WordAstro website by chatting with AI")}</p>
  <div class="mt-12 w-full max-w-[686px]">
    <div class="mb-4 flex justify-center">
      <div role="group" aria-label={t("AI mode")} class="inline-flex rounded-lg bg-primary/5 p-1">
        <button
          type="button"
          aria-pressed={!feature}
          class="h-9 rounded-md px-3 text-[15px] {feature ? 'text-wa-table-cell hover:text-wa-control' : 'bg-card font-medium text-wa-control shadow-sm'}"
          onclick={() => (mode = "build")}
        >{t("Build a site")}</button>
        <button
          type="button"
          aria-pressed={feature}
          class="h-9 rounded-md px-3 text-[15px] {feature ? 'bg-card font-medium text-wa-control shadow-sm' : 'text-wa-table-cell hover:text-wa-control'}"
          onclick={() => (mode = "feature")}
        >{t("Add a feature")}</button>
      </div>
    </div>
    <PromptBox
      {t}
      tone="light"
      bind:value={prompt}
      placeholder={feature ? t("What should your site do?") : t("What's your site about?")}
      onsend={send}
    />
  </div>
  {#if feature && recent.length > 0}
    <div class="mt-8 w-full max-w-[686px]">
      <p class="text-admin font-medium tracking-[0.08em] uppercase">{t("Recent chats")}</p>
      <div class="mt-3 flex flex-col gap-1">
        {#each recent as conversation (conversation.id)}
          <button
            type="button"
            class="flex flex-col items-start gap-0.5 rounded-md px-3 py-2 text-start hover:bg-primary/5 focus-visible:shadow-wa-focus"
            onclick={() => onopenconversation?.(conversation.id)}
          >
            <span class="line-clamp-1 text-admin-lg">{conversation.title || conversation.id}</span>
          </button>
        {/each}
      </div>
    </div>
  {/if}
  <div class="mt-12 flex max-w-[700px] flex-wrap justify-center gap-3">
    {#each starters as starter}
      <button type="button" class="h-10 rounded-lg bg-primary px-3.5 text-[15px] text-primary-foreground hover:bg-wa-primary-hover focus-visible:shadow-wa-focus" onclick={() => (prompt = t(starter))}>{t(starter)}</button>
    {/each}
  </div>
</section>
