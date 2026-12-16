<script lang="ts">
// Cards under one assistant reply: failed tool steps, pending changesets and entries the AI created or changed.
import type { WaI18n } from "@wa/i18n"
import { ExternalLink } from "@wa/icons/svelte"
import type { AgentWorkspacePage } from "../agent.ts"
import type { FeatureMessage } from "../texts.ts"

interface Props {
  t: WaI18n["t"]
  message: FeatureMessage
  /** Workspace pages, used to resolve an entry's public slug for "View page". */
  pages?: AgentWorkspacePage[]
  tone?: "dark" | "light"
}

let { t, message, pages = [], tone = "light" }: Props = $props()
const dark = $derived(tone === "dark")
const pending = $derived((message.changesets ?? []).filter((item) => item.status === "pending"))
const action = $derived(
  dark
    ? "inline-flex w-max items-center rounded-full border border-white/20 px-4 py-2 text-[15px] font-medium hover:bg-white/5 focus-visible:shadow-wa-focus"
    : "inline-flex w-max items-center rounded-full border border-primary px-4 py-2 text-[15px] font-medium hover:bg-primary/5 focus-visible:shadow-wa-focus",
)
const muted = $derived(dark ? "text-admin text-white/60" : "text-admin text-wa-table-cell")

function editorHref(id: string, collection: string): string {
  return collection === "posts" ? `/wa-admin/posts/${id}` : `/wa-admin/pages/${id}`
}

function slugOf(id: string): string {
  return pages.find((page) => page.id === id)?.slug ?? ""
}
</script>

<div class="flex flex-col gap-3">
  {#each message.toolCalls ?? [] as call}
    {#if !call.ok}
      <p class={muted}>{t("A step failed: {error}", { error: call.error || call.name })}</p>
    {/if}
  {/each}
  {#each pending as changeset (changeset.id)}
    <div class="flex flex-col gap-3 rounded-2xl p-5 {dark ? 'bg-white/10' : 'bg-primary/5'}">
      <p class="text-[15px] font-medium">{t("Waiting for your approval")}</p>
      <p class={muted}>{changeset.target}</p>
      <a href="/wa-admin/settings/inbox" class={action}>{t("Review in Inbox")}</a>
    </div>
  {/each}
  {#each message.entries ?? [] as entry (entry.id)}
    {@const published = entry.status === "published"}
    {@const slug = slugOf(entry.id)}
    <div class="flex flex-col gap-3 rounded-2xl border p-5 {dark ? 'border-white/15 bg-white/5' : 'border-wa-nav-tab bg-card'}">
      <div class="flex flex-wrap items-center gap-2">
        <p class="text-[15px] font-medium">{entry.title || entry.id}</p>
        <span class="rounded-full border px-2 py-0.5 text-admin {dark ? 'border-white/20 text-white/60' : 'border-wa-nav-tab text-wa-table-cell'}">{published ? t("Published") : t("Draft")}</span>
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <a href={editorHref(entry.id, entry.collection)} class={action}>{t("Open in editor")}</a>
        {#if published && slug}
          <a href={`/${slug}`} target="_blank" rel="noreferrer" class="{action} gap-1.5"><ExternalLink size={16} />{t("View page")}</a>
        {/if}
      </div>
    </div>
  {/each}
</div>
