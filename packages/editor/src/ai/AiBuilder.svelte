<script lang="ts">
// Appearance → AI Builder (docs/09 AIB1–AIB5): the start screen, the chat with the site summary
// card, and the generating view next to the canvas. Chat requests go to the configured AI
// provider; without one the API returns the "No AI provider configured" notice.
import { createI18n } from "@wa/i18n"
import AiPanel from "./AiPanel.svelte"
import BuilderChat from "./BuilderChat.svelte"
import { chatErrorText, requestChat } from "./chat.ts"
import PromptBox from "./PromptBox.svelte"
import { type BuilderView, type ChatMessage, SAMPLE_CHAT, STARTERS } from "./texts.ts"

interface Props {
  locale: string
  /** The design canvas the generating view shows behind the panel. */
  canvasUrl: string
  /** A view to open with the reference sample conversation (layout preview, `?view=`). */
  view?: BuilderView
}

let { locale, canvasUrl, view: initial = "start" }: Props = $props()
// svelte-ignore state_referenced_locally
const { t } = createI18n(locale)
// svelte-ignore state_referenced_locally
let view = $state<BuilderView>(initial)
let prompt = $state("")
let chat = $state<ChatMessage[]>([])
let loading = $state(false)
const shown = $derived(initial !== "start" && chat.length === 0 ? SAMPLE_CHAT : chat)

async function ask(history: ChatMessage[], text: string) {
  if (loading) return
  const next = [...history, { from: "user" as const, text }]
  chat = next
  loading = true
  try {
    const reply = await requestChat(next, { mode: "builder", locale })
    chat = [...chat, { from: "assistant", text: reply }]
  } catch (error) {
    chat = [...chat, { from: "assistant", text: chatErrorText(error, t) }]
  } finally {
    loading = false
  }
}

function start(text: string) {
  prompt = ""
  view = "chat"
  void ask([], text)
}

function reply(text: string) {
  void ask(shown, text)
}
</script>

{#if view === "generating"}
  <div class="flex min-h-0 flex-1 bg-wa-control">
    <iframe src={canvasUrl} title={t("Editor canvas")} tabindex="-1" class="pointer-events-none min-w-0 flex-1 bg-card"></iframe>
    <AiPanel {t} progress={5} {locale} />
  </div>
{:else if view === "start"}
  <section class="flex flex-1 flex-col items-center overflow-y-auto bg-card px-6 pt-20 pb-12 text-wa-control">
    <p class="text-admin tracking-[0.08em] uppercase">{t("AI website builder")}</p>
    <h1 class="mt-8 max-w-[600px] text-center font-serif text-[64px] leading-[1.25]">{t("Build your site in minutes with AI")}</h1>
    <p class="mt-10 text-[21px]">{t("Create a WordAstro website by chatting with AI")}</p>
    <div class="mt-12 w-full max-w-[686px]">
      <PromptBox {t} tone="light" bind:value={prompt} placeholder={t("What's your site about?")} onsend={start} />
    </div>
    <div class="mt-12 flex max-w-[700px] flex-wrap justify-center gap-3">
      {#each STARTERS as starter}
        <button type="button" class="h-10 rounded-lg bg-primary px-3.5 text-[15px] text-primary-foreground hover:bg-wa-primary-hover focus-visible:shadow-wa-focus" onclick={() => (prompt = t(starter))}>{t(starter)}</button>
      {/each}
    </div>
  </section>
{:else}
  <BuilderChat {t} chat={shown} {loading} summary={view === "summary"} oncreate={() => (view = "generating")} onsend={reply} />
{/if}
