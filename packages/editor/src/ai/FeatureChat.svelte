<script lang="ts">
// "Add a feature" chat: agent turns with pending changeset approval cards and failed tool lines.
import type { WaI18n } from "@wa/i18n"
import { onMount } from "svelte"
import { requestAgent } from "./agent.ts"
import { chatErrorText } from "./chat.ts"
import PromptBox from "./PromptBox.svelte"
import type { FeatureMessage } from "./texts.ts"

interface Props {
  t: WaI18n["t"]
  locale: string
  /** Text submitted from the start screen; sent once when the chat opens. */
  start?: string
  /** Reference sample turns for `?view=feature` (layout preview). */
  initial?: FeatureMessage[]
}

let { t, locale, start = "", initial = [] }: Props = $props()
// svelte-ignore state_referenced_locally
let chat = $state<FeatureMessage[]>(initial)
let reply = $state("")
let loading = $state(false)
let scroller = $state<HTMLElement>()

$effect(() => {
  void chat.length
  void loading
  if (scroller) scroller.scrollTo({ top: scroller.scrollHeight })
})

onMount(() => {
  if (start.trim()) void ask(start.trim())
})

async function ask(text: string) {
  if (loading) return
  const history = [...chat, { from: "user" as const, text }]
  chat = history
  loading = true
  try {
    const result = await requestAgent(history, locale)
    chat = [
      ...chat,
      {
        from: "assistant",
        text: result.message,
        toolCalls: result.toolCalls,
        changesets: result.changesets,
      },
    ]
  } catch (error) {
    chat = [...chat, { from: "assistant", text: chatErrorText(error, t) }]
  } finally {
    loading = false
  }
}

function send(text: string) {
  if (loading) return
  reply = ""
  void ask(text)
}
</script>

<section class="flex min-h-0 flex-1 flex-col bg-card text-wa-control">
  <div bind:this={scroller} data-ai-scroll class="mx-auto flex w-full max-w-[700px] flex-1 flex-col gap-12 overflow-y-auto px-5 py-10 text-[16px] leading-[1.6]">
    {#each chat as message}
      {#if message.from === "user"}
        <p class="ms-auto max-w-[80%] rounded-2xl bg-primary/5 px-4 py-2.5">{message.text}</p>
      {:else}
        <div class="flex flex-col gap-3">
          <p class="whitespace-pre-wrap">{message.text}</p>
          {#each message.toolCalls ?? [] as call}
            {#if !call.ok}
              <p class="text-admin text-wa-table-cell">{t("A step failed: {error}", { error: call.error || call.name })}</p>
            {/if}
          {/each}
          {#each (message.changesets ?? []).filter((item) => item.status === "pending") as changeset (changeset.id)}
            <div class="flex flex-col gap-3 rounded-2xl bg-primary/5 p-5">
              <p class="text-[15px] font-medium">{t("Waiting for your approval")}</p>
              <p class="text-admin text-wa-table-cell">{changeset.target}</p>
              <a href="/wa-admin/settings/inbox" class="inline-flex w-max items-center rounded-full border border-primary px-4 py-2 text-[15px] font-medium hover:bg-primary/5 focus-visible:shadow-wa-focus">{t("Review in Inbox")}</a>
            </div>
          {/each}
        </div>
      {/if}
    {/each}
    {#if loading}
      <p role="status" class="text-wa-table-cell">{t("Thinking…")}</p>
    {/if}
  </div>
  <div class="mx-auto flex w-full max-w-[700px] flex-col gap-3 px-5 pb-8">
    <PromptBox {t} tone="light" bind:value={reply} placeholder={t("Reply…")} busy={loading} onsend={send} />
  </div>
</section>
