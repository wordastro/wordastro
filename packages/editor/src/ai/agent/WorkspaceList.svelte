<script lang="ts">
// Forms the AI drafted and the pages using them; a page can be picked to edit it.
import type { WaI18n } from "@wa/i18n"
import type { AgentWorkspace, AgentWorkspacePage } from "../agent.ts"

interface Props {
  t: WaI18n["t"]
  workspace: AgentWorkspace
  selectedPageId?: string | null
  tone?: "dark" | "light"
  onselectpage: (page: AgentWorkspacePage) => void
}

let { t, workspace, selectedPageId = null, tone = "light", onselectpage }: Props = $props()
const dark = $derived(tone === "dark")
const empty = $derived(workspace.definitions.length === 0 && workspace.pages.length === 0)

function formName(id: string): string {
  return workspace.definitions.find((definition) => definition.id === id)?.name ?? id
}
</script>

<div class="flex flex-col gap-5">
  {#if empty}
    <p class={dark ? "text-admin text-white/60" : "text-admin text-wa-table-cell"}>{t("Forms and pages the AI builds will show up here.")}</p>
  {/if}
  <section class="flex flex-col gap-2">
    <h2 class="text-admin font-medium tracking-[0.08em] uppercase {dark ? 'text-white/60' : ''}">{t("Forms")}</h2>
    {#if workspace.definitions.length === 0}
      <p class={dark ? "text-admin text-white/60" : "text-admin text-wa-table-cell"}>{t("No forms yet.")}</p>
    {:else}
      {#each workspace.definitions as definition (definition.id)}
        <div class="flex flex-col gap-1 rounded-md border p-2.5 {dark ? 'border-white/15' : 'border-wa-nav-tab'}">
          <p class="text-admin-lg">{definition.name}</p>
          <div class="flex flex-wrap gap-1.5 text-admin {dark ? 'text-white/60' : 'text-wa-table-cell'}">
            <span class="rounded-full border px-2 py-0.5 {dark ? 'border-white/15' : 'border-wa-nav-tab'}">{definition.status === "active" ? t("Live") : t("Waiting for approval")}</span>
            {#if definition.access === "member"}
              <span class="rounded-full border px-2 py-0.5 {dark ? 'border-white/15' : 'border-wa-nav-tab'}">{t("Members only")}</span>
            {/if}
          </div>
        </div>
      {/each}
    {/if}
  </section>
  <section class="flex flex-col gap-2">
    <h2 class="text-admin font-medium tracking-[0.08em] uppercase {dark ? 'text-white/60' : ''}">{t("Pages with forms")}</h2>
    {#if workspace.pages.length === 0}
      <p class={dark ? "text-admin text-white/60" : "text-admin text-wa-table-cell"}>{t("No pages with forms yet.")}</p>
    {:else}
      {#each workspace.pages as page (page.id)}
        {@const selected = page.id === selectedPageId}
        <div class="flex flex-col gap-1 rounded-md border p-2.5 {selected ? 'border-primary' : dark ? 'border-white/15' : 'border-wa-nav-tab'} {selected ? (dark ? 'bg-white/10' : 'bg-primary/5') : ''}">
          <p class="text-admin-lg">{page.title || page.slug}</p>
          <div class="flex flex-wrap gap-1.5 text-admin {dark ? 'text-white/60' : 'text-wa-table-cell'}">
            <span class="rounded-full border px-2 py-0.5 {dark ? 'border-white/15' : 'border-wa-nav-tab'}">{page.status === "published" ? t("Published") : t("Draft")}</span>
            {#each page.forms as form}
              <span class="rounded-full border px-2 py-0.5 {dark ? 'border-white/15' : 'border-wa-nav-tab'}">{formName(form)}</span>
            {/each}
            {#if page.auth}
              <span class="rounded-full border px-2 py-0.5 {dark ? 'border-white/15' : 'border-wa-nav-tab'}">{t("Sign-up/sign-in")}</span>
            {/if}
          </div>
          <button
            type="button"
            aria-pressed={selected}
            class="mt-1 h-8 w-max rounded-md border px-3 text-admin focus-visible:shadow-wa-focus {selected ? 'border-primary bg-primary text-primary-foreground' : dark ? 'border-white/20 hover:bg-white/5' : 'border-primary hover:bg-primary/5'}"
            onclick={() => onselectpage(page)}
          >{selected ? t("Selected") : t("Select")}</button>
        </div>
      {/each}
    {/if}
  </section>
</div>
