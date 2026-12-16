<script lang="ts">
// Appearance → AI Builder (docs/09 AIB1–AIB5): brief chat, the live plan summary card, and the
// generating view that saves the AI-built design and shows the finished canvas.
import { createI18n } from "@wa/i18n"
import { onDestroy } from "svelte"
import AiPanel from "./AiPanel.svelte"
import BuilderChat from "./BuilderChat.svelte"
import BuilderStart from "./BuilderStart.svelte"
import { type BuilderPlan, requestBuilderBuild, requestBuilderPlan } from "./builder.ts"
import { chatErrorText, requestChat } from "./chat.ts"
import FeatureChat from "./FeatureChat.svelte"
import { type BuilderView, type ChatMessage, SAMPLE_CHAT, SAMPLE_FEATURE_CHAT } from "./texts.ts"

interface Props {
  locale: string
  /** The design canvas the generating view shows behind the panel. */
  canvasUrl: string
  /** A view to open with the reference sample conversation (layout preview, `?view=`). */
  view?: BuilderView
  /** Conversation to resume (`?c=`). */
  conversationId?: string
}

let {
  locale,
  canvasUrl,
  view: initial = "start",
  conversationId: initialConversation = "",
}: Props = $props()
// svelte-ignore state_referenced_locally
const { t } = createI18n(locale)
// svelte-ignore state_referenced_locally
let view = $state<BuilderView>(initial)
let featureStart = $state("")
// svelte-ignore state_referenced_locally
let featureConversation = $state(initialConversation)
let chat = $state<ChatMessage[]>([])
let loading = $state(false)
let plan = $state<BuilderPlan | null>(null)
let brief = $state("")
let planning = $state(false)
let building = $state(false)
// svelte-ignore state_referenced_locally
let progress = $state<number | null>(initial === "generating" ? 5 : null)
let canvasNonce = $state(0)
let buildTimer: ReturnType<typeof setInterval> | undefined

onDestroy(() => {
  if (buildTimer) clearInterval(buildTimer)
})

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

function start(text: string, mode: "build" | "feature") {
  if (mode === "feature") {
    featureStart = text
    featureConversation = ""
    view = "feature"
    return
  }
  view = "chat"
  void ask([], text)
}

function openConversation(id: string) {
  featureStart = ""
  featureConversation = id
  view = "feature"
}

function reply(text: string) {
  void ask(shown, text)
}

function extractBrief(): string {
  const history = chat.length ? chat : shown
  const user = history.filter((message) => message.from === "user").map((message) => message.text)
  return user.join("\n").trim()
}

async function planFromChat() {
  if (planning) return
  const text = extractBrief()
  if (!text) return
  brief = text
  planning = true
  try {
    const result = await requestBuilderPlan(text, locale)
    plan = result.plan
    view = "summary"
  } catch (error) {
    chat = [...shown, { from: "assistant", text: chatErrorText(error, t) }]
    view = "chat"
  } finally {
    planning = false
  }
}

async function startBuild() {
  if (building) return
  const text = brief || extractBrief() || "Build a website"
  brief = text
  building = true
  view = "generating"
  progress = 0
  if (buildTimer) clearInterval(buildTimer)
  buildTimer = setInterval(() => {
    if (progress !== null && progress < 5) progress += 1
  }, 500)
  try {
    await requestBuilderBuild(text, locale, plan)
    if (buildTimer) clearInterval(buildTimer)
    progress = null
    canvasNonce += 1
  } catch (error) {
    if (buildTimer) clearInterval(buildTimer)
    progress = null
    view = "chat"
    chat = [...shown, { from: "assistant", text: chatErrorText(error, t) }]
  } finally {
    building = false
  }
}
</script>

{#if view === "generating"}
  <div class="flex min-h-0 flex-1 bg-wa-control">
    <iframe src={canvasNonce ? `${canvasUrl}?t=${canvasNonce}` : canvasUrl} title={t("Editor canvas")} tabindex="-1" class="pointer-events-none min-w-0 flex-1 bg-card"></iframe>
    <AiPanel {t} {progress} {locale} />
  </div>
{:else if view === "start"}
  <BuilderStart {t} onsend={start} onopenconversation={openConversation} />
{:else if view === "feature"}
  <FeatureChat
    {t}
    {locale}
    start={featureStart}
    conversationId={featureConversation}
    initial={initial === "feature" && !featureConversation ? SAMPLE_FEATURE_CHAT : []}
  />
{:else if view === "summary"}
  <BuilderChat
    {t}
    chat={shown}
    {loading}
    summary
    {plan}
    oncreate={() => void startBuild()}
    onupdate={() => (view = "chat")}
    onsend={reply}
  />
{:else}
  <BuilderChat
    {t}
    chat={shown}
    {loading}
    summary={false}
    {planning}
    oncreate={() => void startBuild()}
    onplan={() => void planFromChat()}
    onsend={reply}
  />
{/if}
