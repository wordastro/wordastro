<script lang="ts">
// "Add a feature" chat: agent turns with entry and changeset cards, past conversations and the
// forms/pages workspace panel; a selected page is attached to each request.
import type { WaI18n } from "@wa/i18n"
import { ClipboardList, FileText, History } from "@wa/icons/svelte"
import { onMount } from "svelte"
import AgentCards from "./agent/AgentCards.svelte"
import ConversationList from "./agent/ConversationList.svelte"
import WorkspaceList from "./agent/WorkspaceList.svelte"
import {
  type AgentConversationSummary,
  type AgentWorkspace,
  type AgentWorkspacePage,
  getConversation,
  getWorkspace,
  listConversations,
  requestAgent,
} from "./agent.ts"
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
  /** Conversation to resume (`?c=`). */
  conversationId?: string
}

let { t, locale, start = "", initial = [], conversationId: initialId = "" }: Props = $props()
// svelte-ignore state_referenced_locally
let chat = $state<FeatureMessage[]>(initial)
// svelte-ignore state_referenced_locally
let conversationId = $state(initialId)
let reply = $state("")
let loading = $state(false)
let panel = $state<"history" | "workspace" | null>(null)
let conversations = $state<AgentConversationSummary[]>([])
let workspace = $state<AgentWorkspace>({ definitions: [], pages: [] })
let selectedPage = $state<AgentWorkspacePage | null>(null)
let scroller = $state<HTMLElement>()
const chip = $derived(
  selectedPage
    ? {
        label: t("Editing: {title}", { title: selectedPage.title || selectedPage.slug }),
        icon: FileText,
      }
    : null,
)

$effect(() => {
  void chat.length
  void loading
  if (scroller) scroller.scrollTo({ top: scroller.scrollHeight })
})

onMount(() => {
  void refreshConversations()
  void refreshWorkspace()
  if (initialId) void loadConversation(initialId)
  else if (start.trim()) void ask(start.trim())
})

async function refreshConversations() {
  try {
    conversations = await listConversations()
  } catch {
    conversations = []
  }
}

async function refreshWorkspace() {
  try {
    workspace = await getWorkspace()
  } catch {
    workspace = { definitions: [], pages: [] }
  }
}

function syncUrl(id: string | null) {
  const url = new URL(window.location.href)
  if (id) url.searchParams.set("c", id)
  else url.searchParams.delete("c")
  window.history.replaceState({}, "", url)
}

async function loadConversation(id: string) {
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
    syncUrl(detail.id)
  } catch (error) {
    chat = [...chat, { from: "assistant", text: chatErrorText(error, t) }]
  }
}

async function ask(text: string) {
  if (loading) return
  const history = [...chat, { from: "user" as const, text }]
  chat = history
  loading = true
  try {
    const result = await requestAgent(history, {
      locale,
      ...(conversationId ? { conversationId } : {}),
      ...(selectedPage ? { pageId: selectedPage.id } : {}),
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
      syncUrl(result.conversationId)
    }
    if (result.entries.length || result.changesets.length) void refreshWorkspace()
    void refreshConversations()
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

function toggle(name: "history" | "workspace") {
  panel = panel === name ? null : name
}

function newChat() {
  chat = []
  conversationId = ""
  reply = ""
  selectedPage = null
  syncUrl(null)
}

function selectConversation(id: string) {
  if (loading) return
  void loadConversation(id)
}
</script>

<section class="flex min-h-0 flex-1 bg-card text-wa-control">
  {#if panel}
    <aside class="flex max-h-[40vh] w-full shrink-0 flex-col gap-3 overflow-y-auto border-b border-wa-nav-tab p-4 md:max-h-none md:w-72 md:border-e md:border-b-0">
      {#if panel === "history"}
        <ConversationList
          {t}
          {locale}
          {conversations}
          activeId={conversationId}
          onselect={selectConversation}
          onnew={newChat}
        />
      {:else}
        <WorkspaceList {t} {workspace} selectedPageId={selectedPage?.id ?? null} onselectpage={(page) => (selectedPage = page)} />
      {/if}
    </aside>
  {/if}
  <div class="flex min-h-0 min-w-0 flex-1 flex-col">
    <div class="flex items-center gap-2 border-b border-wa-nav-tab px-5 py-2">
      <button
        type="button"
        aria-pressed={panel === "history"}
        class="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-admin hover:bg-primary/5 focus-visible:shadow-wa-focus {panel === 'history' ? 'bg-primary/5 font-medium' : ''}"
        onclick={() => toggle("history")}
      ><History size={16} />{t("History")}</button>
      <button
        type="button"
        aria-pressed={panel === "workspace"}
        class="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-admin hover:bg-primary/5 focus-visible:shadow-wa-focus {panel === 'workspace' ? 'bg-primary/5 font-medium' : ''}"
        onclick={() => toggle("workspace")}
      ><ClipboardList size={16} />{t("Forms & pages")}</button>
    </div>
    <div bind:this={scroller} data-ai-scroll class="mx-auto flex w-full max-w-[700px] flex-1 flex-col gap-12 overflow-y-auto px-5 py-10 text-[16px] leading-[1.6]">
      {#each chat as message}
        {#if message.from === "user"}
          <p class="ms-auto max-w-[80%] rounded-2xl bg-primary/5 px-4 py-2.5">{message.text}</p>
        {:else}
          <div class="flex flex-col gap-3">
            <p class="whitespace-pre-wrap">{message.text}</p>
            <AgentCards {t} {message} pages={workspace.pages} />
          </div>
        {/if}
      {/each}
      {#if loading}
        <p role="status" class="text-wa-table-cell">{t("Thinking…")}</p>
      {/if}
    </div>
    <div class="mx-auto flex w-full max-w-[700px] flex-col gap-3 px-5 pb-8">
      <PromptBox {t} tone="light" bind:value={reply} placeholder={t("Reply…")} busy={loading} {chip} onclearchip={() => (selectedPage = null)} onsend={send} />
    </div>
  </div>
</section>
