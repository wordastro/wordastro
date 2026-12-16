<script lang="ts">
// Agent chat thread: conversation turns with changeset/entry cards, owned conversation id, page
// context and message state; exposes send/newChat/loadConversation/setPage/clearPage to callers.
import type { WaI18n } from "@wa/i18n"
import { onMount } from "svelte"
import {
  type AgentWorkspace,
  type AgentWorkspacePage,
  getConversation,
  requestAgent,
} from "../agent.ts"
import { chatErrorText } from "../chat.ts"
import type { FeatureMessage } from "../texts.ts"
import AgentCards from "./AgentCards.svelte"

interface Props {
  t: WaI18n["t"]
  locale: string
  tone?: "dark" | "light"
  initial?: FeatureMessage[]
  initialConversationId?: string
  initialPage?: AgentWorkspacePage | null
  workspace?: AgentWorkspace
  onconversation?: (id: string | null) => void
  onreply?: () => void
  onpage?: (page: AgentWorkspacePage | null) => void
  onbusy?: (busy: boolean) => void
}

let {
  t,
  locale,
  tone = "light",
  initial = [],
  initialConversationId = "",
  initialPage = null,
  workspace = { definitions: [], pages: [] },
  onconversation,
  onreply,
  onpage,
  onbusy,
}: Props = $props()
// svelte-ignore state_referenced_locally
let chat = $state<FeatureMessage[]>(initial)
// svelte-ignore state_referenced_locally
let conversationId = $state(initialConversationId)
// svelte-ignore state_referenced_locally
let page = $state<AgentWorkspacePage | null>(initialPage)
let loading = $state(false)
let scroller = $state<HTMLElement>()
const dark = $derived(tone === "dark")

$effect(() => {
  void chat.length
  void loading
  if (scroller) scroller.scrollTo({ top: scroller.scrollHeight })
})

$effect(() => {
  onpage?.(page)
})

$effect(() => {
  onbusy?.(loading)
})

onMount(() => {
  if (initialConversationId) void loadConversation(initialConversationId)
})
export async function loadConversation(id: string) {
  try {
    const detail = await getConversation(id)
    conversationId = detail.id
    chat = detail.messages.map((message) => ({
      from: message.role === "user" ? "user" : "assistant",
      text: message.text,
      ...(message.toolCalls ? { toolCalls: message.toolCalls } : {}),
      ...(message.changesets ? { changesets: message.changesets } : {}),
      ...(message.entries ? { entries: message.entries } : {}),
    }))
    onconversation?.(detail.id)
  } catch (error) {
    chat = [...chat, { from: "assistant", text: chatErrorText(error, t) }]
  }
}
export async function send(text: string) {
  if (loading) return
  const history = [...chat, { from: "user" as const, text }]
  chat = history
  loading = true
  try {
    const result = await requestAgent(history, {
      locale,
      ...(conversationId ? { conversationId } : {}),
      ...(page ? { pageId: page.id } : {}),
    })
    chat = [
      ...chat,
      {
        from: "assistant",
        text: result.message,
        toolCalls: result.toolCalls,
        changesets: result.changesets,
        entries: result.entries,
      },
    ]
    if (result.conversationId) {
      conversationId = result.conversationId
      onconversation?.(result.conversationId)
    }
    onreply?.()
  } catch (error) {
    chat = [...chat, { from: "assistant", text: chatErrorText(error, t) }]
  } finally {
    loading = false
  }
}
export function newChat() {
  chat = []
  conversationId = ""
  page = null
  onconversation?.(null)
}
export function setPage(next: AgentWorkspacePage | null) {
  page = next
}
export function clearPage() {
  page = null
}
</script>

<div
  bind:this={scroller}
  data-ai-scroll
  class="flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto pb-4 {dark ? 'px-6' : 'mx-auto w-full max-w-[700px] px-5 py-10 text-[16px] leading-[1.6]'}"
>
  {#each chat as message}
    {#if message.from === "user"}
      <p class="ms-auto rounded-2xl px-4 py-2 {dark ? 'max-w-[85%] bg-white/10 text-[15px]' : 'max-w-[80%] bg-primary/5 py-2.5'}">{message.text}</p>
    {:else}
      <div class="flex flex-col gap-3">
        <p class="whitespace-pre-wrap {dark ? 'text-[15px] text-white/80' : ''}">{message.text}</p>
        <AgentCards {t} {message} pages={workspace.pages} {tone} />
      </div>
    {/if}
  {/each}
  {#if loading}
    <p role="status" class={dark ? "text-[15px] text-white/60" : "text-wa-table-cell"}>{t("Thinking…")}</p>
  {/if}
</div>
