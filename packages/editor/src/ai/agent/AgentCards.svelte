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
}

let { t, message, pages = [] }: Props = $props()
const pending = $derived((message.changesets ?? []).filter((item) => item.status === "pending"))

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
      <p class="text-admin text-wa-table-cell">{t("A step failed: {error}", { error: call.error || call.name })}</p>
    {/if}
  {/each}
  {#each pending as changeset (changeset.id)}
    <div class="flex flex-col gap-3 rounded-2xl bg-primary/5 p-5">
      <p class="text-[15px] font-medium">{t("Waiting for your approval")}</p>
      <p class="text-admin text-wa-table-cell">{changeset.target}</p>
      <a href="/wa-admin/settings/inbox" class="inline-flex w-max items-center rounded-full border border-primary px-4 py-2 text-[15px] font-medium hover:bg-primary/5 focus-visible:shadow-wa-focus">{t("Review in Inbox")}</a>
    </div>
  {/each}
  {#each message.entries ?? [] as entry (entry.id)}
    {@const published = entry.status === "published"}
    {@const slug = slugOf(entry.id)}
    <div class="flex flex-col gap-3 rounded-2xl border border-wa-nav-tab bg-card p-5">
      <div class="flex flex-wrap items-center gap-2">
        <p class="text-[15px] font-medium">{entry.title || entry.id}</p>
        <span class="rounded-full border border-wa-nav-tab px-2 py-0.5 text-admin text-wa-table-cell">{published ? t("Published") : t("Draft")}</span>
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <a href={editorHref(entry.id, entry.collection)} class="inline-flex w-max items-center rounded-full border border-primary px-4 py-2 text-[15px] font-medium hover:bg-primary/5 focus-visible:shadow-wa-focus">{t("Open in editor")}</a>
        {#if published && slug}
          <a href={`/${slug}`} target="_blank" rel="noreferrer" class="inline-flex w-max items-center gap-1.5 rounded-full border border-wa-nav-tab px-4 py-2 text-[15px] font-medium hover:bg-primary/5 focus-visible:shadow-wa-focus"><ExternalLink size={16} />{t("View page")}</a>
        {/if}
      </div>
    </div>
  {/each}
</div>
