<script lang="ts">
// The editor's AI panel (docs/09 AIB4–AIB8): design chat with quick actions, plus History and
// Forms & pages views that open the agent mode with saved conversations and page context.

import type { BlockNode } from "@wa/blocks"
import type { WaI18n } from "@wa/i18n"
import {
  ChevronLeft,
  ClipboardList,
  EllipsisVertical,
  FileText,
  History,
  Image,
  LayoutTemplate,
  X,
} from "@wa/icons/svelte"
import { onMount } from "svelte"
import type { ColorRole, Palette, PaletteColors } from "../site/palette.ts"
import type { CanvasSelection } from "../site/protocol.ts"
import type { SectionPlacement, SectionTemplateId } from "../site/sections.ts"
import AgentThread from "./agent/AgentThread.svelte"
import ConversationList from "./agent/ConversationList.svelte"
import DesignChat from "./agent/DesignChat.svelte"
import WorkspaceList from "./agent/WorkspaceList.svelte"
import {
  type AgentConversationSummary,
  type AgentWorkspace,
  type AgentWorkspacePage,
  getWorkspace,
  listConversations,
} from "./agent.ts"
import { createDesignChat } from "./designChat.svelte.ts"
import PromptBox from "./PromptBox.svelte"

interface Props {
  t: WaI18n["t"]
  selected?: CanvasSelection | null
  /** Build still running: shows the steps done so far and no suggestions (AIB4). */
  progress?: number | null
  locale?: string
  /** Concise design/selection state for the server prompt. */
  context?: string
  blocks?: BlockNode[]
  /** Palettes derived from the current design's cover accent. */
  palettes?: Palette[]
  onclose?: () => void
  onclearcontext?: () => void
  /** Applies a palette to the selected block (`key`) or the whole site (`key: null`). */
  onpalette?: (colors: PaletteColors, key: string | null) => void
  oncolor?: (color: string, role: ColorRole, key: string | null) => void
  oninsert?: (
    template: SectionTemplateId,
    targetKey: string | null,
    placement: SectionPlacement,
  ) => void
}

let {
  t,
  selected = null,
  progress = null,
  locale = "en",
  context,
  blocks = [],
  palettes = [],
  onclose,
  onclearcontext,
  onpalette,
  oncolor,
  oninsert,
}: Props = $props()
const design = createDesignChat(() => ({
  t,
  selected,
  blocks,
  context,
  locale,
  palettes,
  onpalette,
  oncolor,
  oninsert,
}))
let mode = $state<"design" | "agent">("design")
let panel = $state<"history" | "workspace" | null>(null)
let conversations = $state<AgentConversationSummary[]>([])
let workspace = $state<AgentWorkspace>({ definitions: [], pages: [] })
let agentKey = $state(0)
let agentConversationId = $state("")
let agentInitialPage = $state<AgentWorkspacePage | null>(null)
let agentPage = $state<AgentWorkspacePage | null>(null)
let agentBusy = $state(false)
let agentPrompt = $state("")
let thread = $state<ReturnType<typeof AgentThread> | undefined>()

onMount(() => {
  void refreshWorkspace()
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

function startAgent(page: AgentWorkspacePage | null = null, conversationId = "") {
  agentInitialPage = page
  agentPage = page
  agentConversationId = conversationId
  agentKey += 1
  mode = "agent"
  panel = null
}

function togglePanel(name: "history" | "workspace") {
  if (panel === name) {
    panel = null
    return
  }
  panel = name
  if (name === "history") void refreshConversations()
  else void refreshWorkspace()
}

function selectPage(page: AgentWorkspacePage) {
  if (mode === "agent" && thread) {
    thread.setPage(page)
    panel = null
    return
  }
  startAgent(page)
}

function sendAgent(text: string) {
  agentPrompt = ""
  void thread?.send(text)
}

function goBack() {
  if (panel) panel = null
  else mode = "design"
}

const chip = $derived(
  mode === "agent"
    ? agentPage
      ? {
          label: t("Editing: {title}", { title: agentPage.title || agentPage.slug }),
          icon: FileText,
        }
      : null
    : selected
      ? { label: selected.title, icon: selected.type === "core/image" ? Image : LayoutTemplate }
      : null,
)
const icon =
  "flex size-8 items-center justify-center rounded-xs text-white hover:text-primary focus-visible:shadow-wa-focus"
const activeIcon = `${icon} aria-pressed:text-primary`
</script>

<aside aria-label={t("AI assistant")} class="flex h-full w-[375px] shrink-0 flex-col bg-wa-control text-white">
  <div class="flex h-[68px] shrink-0 items-center justify-end gap-2 px-4">
    {#if panel || mode === "agent"}
      <button type="button" aria-label={t("Back")} class={icon} onclick={goBack}><ChevronLeft size={20} /></button>
    {/if}
    <button type="button" aria-label={t("Options")} title={t("Not configured")} class={icon} disabled><EllipsisVertical size={20} /></button>
    <button type="button" aria-label={t("History")} title={t("History")} aria-pressed={panel === "history"} class={activeIcon} onclick={() => togglePanel("history")}><History size={20} /></button>
    <button type="button" aria-label={t("Forms & pages")} title={t("Forms & pages")} aria-pressed={panel === "workspace"} class={activeIcon} onclick={() => togglePanel("workspace")}><ClipboardList size={20} /></button>
    {#if onclose}<button type="button" aria-label={t("Close")} class={icon} onclick={onclose}><X size={22} /></button>{/if}
  </div>
  {#if panel === "history"}
    <div class="flex min-h-0 flex-1 flex-col overflow-y-auto px-6 pb-4">
      <ConversationList
        {t}
        {locale}
        {conversations}
        activeId={agentConversationId}
        tone="dark"
        onselect={(id) => startAgent(null, id)}
        onnew={() => startAgent()}
      />
    </div>
  {:else if panel === "workspace"}
    <div class="flex min-h-0 flex-1 flex-col overflow-y-auto px-6 pb-4">
      <WorkspaceList {t} {workspace} selectedPageId={agentPage?.id ?? null} tone="dark" onselectpage={selectPage} />
    </div>
  {:else if mode === "agent"}
    {#key agentKey}
      <AgentThread
        bind:this={thread}
        {t}
        {locale}
        tone="dark"
        {workspace}
        initialConversationId={agentConversationId}
        initialPage={agentInitialPage}
        onconversation={(id) => (agentConversationId = id ?? "")}
        onpage={(page) => (agentPage = page)}
        onbusy={(busy) => (agentBusy = busy)}
        onreply={() => {
          void refreshWorkspace()
          void refreshConversations()
        }}
      />
    {/key}
  {:else}
    <DesignChat
      {t}
      {progress}
      chat={design.chat}
      {selected}
      loading={design.loading}
      onask={design.ask}
      onpalette={design.applyColors}
      oncolor={design.applyCustomColor}
      onsection={design.applySection}
    />
  {/if}
  <div class="flex shrink-0 flex-col gap-3 px-4 pb-4">
    {#if mode === "design"}
      {#if selected?.type === "core/image"}
        <div class="flex gap-2">
          <button type="button" class="rounded-sm border border-white/20 px-3 py-1.5 text-admin hover:bg-white/5" onclick={() => design.ask(t("Generate image"))}>{t("Generate image")}</button>
          <button type="button" class="rounded-sm border border-white/20 px-3 py-1.5 text-admin hover:bg-white/5" onclick={() => design.ask(t("Edit image"))}>{t("Edit image")}</button>
        </div>
      {/if}
      <PromptBox
        {t}
        bind:value={design.prompt}
        placeholder={t("Ask anything…")}
        {chip}
        busy={design.loading}
        onclearchip={onclearcontext}
        onsend={design.ask}
      />
    {:else}
      <PromptBox
        {t}
        bind:value={agentPrompt}
        placeholder={t("Reply…")}
        {chip}
        busy={agentBusy}
        onclearchip={() => thread?.clearPage()}
        onsend={sendAgent}
      />
    {/if}
  </div>
</aside>
