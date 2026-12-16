<script lang="ts">
// Past AI conversations: a "New chat" button and the list with relative local dates.
import type { WaI18n } from "@wa/i18n"
import { Plus } from "@wa/icons/svelte"
import type { AgentConversationSummary } from "../agent.ts"

interface Props {
  t: WaI18n["t"]
  locale: string
  conversations: AgentConversationSummary[]
  activeId?: string | null
  tone?: "dark" | "light"
  onselect: (id: string) => void
  onnew: () => void
}

let { t, locale, conversations, activeId = null, tone = "light", onselect, onnew }: Props = $props()
const dark = $derived(tone === "dark")

function formatDate(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(date)
}
</script>

<div class="flex flex-col gap-1">
  <button type="button" class="mb-2 flex h-9 items-center gap-2 rounded-md border px-3 text-[15px] font-medium focus-visible:shadow-wa-focus {dark ? 'border-white/20 text-white hover:bg-white/5' : 'border-primary hover:bg-primary/5'}" onclick={onnew}>
    <Plus size={16} />{t("New chat")}
  </button>
  {#if conversations.length === 0}
    <p class={dark ? "text-admin text-white/60" : "text-admin text-wa-table-cell"}>{t("No conversations yet.")}</p>
  {:else}
    {#each conversations as conversation (conversation.id)}
      {@const active = conversation.id === activeId}
      <button
        type="button"
        aria-current={active ? "true" : undefined}
        class="flex flex-col items-start gap-0.5 rounded-md px-3 py-2 text-start focus-visible:shadow-wa-focus {dark ? (active ? 'bg-white/10 font-medium' : 'hover:bg-white/5') : (active ? 'bg-primary/5 font-medium' : 'hover:bg-primary/5')}"
        onclick={() => onselect(conversation.id)}
      >
        <span class="line-clamp-1 text-admin-lg">{conversation.title || conversation.id}</span>
        <span class={dark ? "text-admin text-white/60" : "text-admin text-wa-table-cell"}>{formatDate(conversation.updatedAt)}</span>
      </button>
    {/each}
  {/if}
</div>
