<script lang="ts">
// "Add a feature" chat: agent turns with entry and changeset cards, past conversations and the
// forms/pages workspace panel; a selected page is attached to each request.
import type { WaI18n } from "@wa/i18n"
import { ClipboardList, FileText, History } from "@wa/icons/svelte"
import { onMount } from "svelte"
import AgentThread from "./agent/AgentThread.svelte"
import ConversationList from "./agent/ConversationList.svelte"
import WorkspaceList from "./agent/WorkspaceList.svelte"
import {
  type AgentConversationSummary,
  type AgentWorkspace,
  type AgentWorkspacePage,
  getWorkspace,
  listConversations,
} from "./agent.ts"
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
let conversationId = $state(initialId)
let reply = $state("")
let loading = $state(false)
let panel = $state<"history" | "workspace" | null>(null)
let conversations = $state<AgentConversationSummary[]>([])
let workspace = $state<AgentWorkspace>({ definitions: [], pages: [] })
let selectedPage = $state<AgentWorkspacePage | null>(null)
let thread = $state<ReturnType<typeof AgentThread> | undefined>()
const chip = $derived(
  selectedPage
    ? {
        label: t("Editing: {title}", { title: selectedPage.title || selectedPage.slug }),
        icon: FileText,
      }
    : null,
)

onMount(() => {
  void refreshConversations()
  void refreshWorkspace()
  if (start.trim()) void thread?.send(start.trim())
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
function send(text: string) {
  if (loading) return
  reply = ""
  void thread?.send(text)
}
function toggle(name: "history" | "workspace") {
  panel = panel === name ? null : name
}
function newChat() {
  thread?.newChat()
  reply = ""
}
function selectConversation(id: string) {
  if (loading) return
  void thread?.loadConversation(id)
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
        <WorkspaceList {t} {workspace} selectedPageId={selectedPage?.id ?? null} onselectpage={(page) => thread?.setPage(page)} />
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
    <AgentThread
      bind:this={thread}
      {t}
      {locale}
      {initial}
      {workspace}
      initialConversationId={initialId}
      onconversation={(id) => {
        conversationId = id ?? ""
        syncUrl(id)
      }}
      onreply={() => {
        void refreshWorkspace()
        void refreshConversations()
      }}
      onpage={(page) => (selectedPage = page)}
      onbusy={(busy) => (loading = busy)}
    />
    <div class="mx-auto flex w-full max-w-[700px] flex-col gap-3 px-5 pb-8">
      <PromptBox {t} tone="light" bind:value={reply} placeholder={t("Reply…")} busy={loading} {chip} onclearchip={() => thread?.clearPage()} onsend={send} />
    </div>
  </div>
</section>
