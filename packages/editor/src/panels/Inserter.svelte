<script lang="ts">
// Block inserter (docs/07 §4.3) with the reference's Blocks / Patterns / Media tabs: blocks are
// searched over titles and keywords and grouped by category, Media inserts a library image.
import type { BlockNode } from "@wa/blocks"
import {
  Bookmark,
  Columns3,
  LayoutTemplate,
  Megaphone,
  Pencil,
  Pilcrow,
  Search,
  X,
} from "@wa/icons/svelte"
import type { Component } from "svelte"
import { onMount } from "svelte"
import { getEditorContext } from "../context.ts"
import { CATEGORIES } from "../labels.ts"
import { startInserterDrag } from "../site/drag.ts"
import { SECTION_TEMPLATES, type SectionTemplateId } from "../site/sections.ts"
import BlockButtons from "./BlockButtons.svelte"
import ComponentEditorModal from "./ComponentEditorModal.svelte"
import MediaTab from "./MediaTab.svelte"
import { searchBlocks } from "./search.ts"

interface Props {
  onpick: (type: string, attrs?: Record<string, unknown>) => void
  onclose: () => void
  /** Text typed into the quick inserter before "Browse all". */
  initial?: string
  /** Site editor: items drag onto the canvas iframe and a Components tab is shown (docs/21 §6). */
  site?: boolean
  /** Blocks this inserter offers (the site editor leaves out blocks that need data first). */
  accepts?: (type: string) => boolean
  /** Site editor: inserts a composition section from the Patterns tab. */
  onpattern?: (template: SectionTemplateId) => void
  /** Site editor: inserts copied blocks from an unsynced stored pattern. */
  onblocks?: (blocks: BlockNode[]) => void
}

let { onpick, onclose, initial = "", site = false, accepts, onpattern, onblocks }: Props = $props()
const { store, t, components: catalog = [], patterns: savedPatterns = [] } = getEditorContext()
// svelte-ignore state_referenced_locally
let query = $state(initial)
let tab = $state<"blocks" | "components" | "patterns" | "media">("blocks")
let search = $state<HTMLInputElement>()
let tablist = $state<HTMLElement>()

let editorOpen = $state(false)
let editingComponent = $state<string | null>(null)

const catalogNames = new Set(catalog.map((component) => component.name))
const found = $derived(
  searchBlocks(store.registry, t, query, accepts).filter((block) => !catalogNames.has(block.name)),
)
const filteredPatterns = $derived.by(() => {
  const needle = query.trim().toLowerCase()
  return SECTION_TEMPLATES.filter(
    (pattern) =>
      !needle ||
      t(pattern.name).toLowerCase().includes(needle) ||
      t(pattern.description).toLowerCase().includes(needle),
  )
})
const filteredSavedPatterns = $derived.by(() => {
  const needle = query.trim().toLowerCase()
  return savedPatterns.filter(
    (pattern) =>
      !needle ||
      pattern.title.toLowerCase().includes(needle) ||
      (pattern.description ?? "").toLowerCase().includes(needle) ||
      pattern.slug.toLowerCase().includes(needle),
  )
})
const groups = $derived(
  CATEGORIES.map((category) => ({
    ...category,
    blocks: found.filter((block) => block.category === category.id),
  })).filter((group) => group.blocks.length > 0),
)
const filteredComponents = $derived.by(() => {
  const needle = query.trim().toLowerCase()
  return catalog.filter(
    (component) =>
      !needle ||
      component.name.toLowerCase().includes(needle) ||
      component.label.toLowerCase().includes(needle) ||
      (component.description ?? "").toLowerCase().includes(needle),
  )
})
const SECTION_ICONS: Record<SectionTemplateId, Component> = {
  text: Pilcrow,
  columns: Columns3,
  callout: Megaphone,
}
const savedPatternDrag = (pattern: (typeof savedPatterns)[number]) =>
  pattern.synced
    ? ({ type: "core/ref", attrs: { ref: pattern.id } } as const)
    : ({ blocks: pattern.content } as const)
const defaultsOf = (component: (typeof catalog)[number]) =>
  Object.fromEntries(
    component.props
      .filter((prop) => "default" in prop && prop.default !== undefined)
      .map((prop) => [prop.name, prop.default]),
  )
// svelte-ignore state_referenced_locally
const TABS = [
  { id: "blocks", label: t("Blocks") },
  ...(site ? [{ id: "components", label: t("Components") } as const] : []),
  { id: "patterns", label: t("Patterns") },
  { id: "media", label: t("Media") },
] as const
const tabClass =
  "-mb-px flex items-center border-b-2 border-transparent px-4 hover:text-primary aria-selected:border-wa-control aria-selected:font-medium focus-visible:shadow-wa-focus"

// As in the reference the open inserter focuses its selected tab; a query from the quick inserter
// keeps typing in the search.
onMount(() =>
  (initial ? search : tablist?.querySelector<HTMLElement>("[aria-selected=true]"))?.focus(),
)
</script>

<section aria-label={t("Block inserter")} class="flex h-full flex-col text-admin">
  <div class="flex h-12 shrink-0 items-stretch border-b border-wa-nav-tab pe-4">
    <div bind:this={tablist} role="tablist" aria-label={t("Block inserter")} class="flex items-stretch">
      {#each TABS as item (item.id)}
        <button type="button" role="tab" id="inserter-tab-{item.id}" aria-selected={tab === item.id} aria-controls="inserter-panel" class={tabClass} onclick={() => (tab = item.id)}>
          {item.label}
        </button>
      {/each}
    </div>
    <span class="flex-1"></span>
    <button type="button" aria-label={t("Close")} class="flex w-6 items-center justify-center hover:text-primary focus-visible:shadow-wa-focus" onclick={onclose}>
      <X size={24} strokeWidth={1.5} />
    </button>
  </div>
  <div id="inserter-panel" role="tabpanel" aria-labelledby="inserter-tab-{tab}" class="flex min-h-0 flex-1 flex-col">
    {#if tab === "media"}
      <MediaTab {onpick} draggable={site} />
    {:else}
      <div class="flex flex-col gap-4 overflow-y-auto p-4 [scrollbar-gutter:stable] *:shrink-0">
        <label class="flex h-10 items-center gap-2 rounded-xs border border-wa-control px-3 focus-within:shadow-wa-focus">
          <Search size={20} strokeWidth={1.5} aria-hidden="true" />
          <input
            bind:this={search}
            bind:value={query}
            type="search"
            class="min-w-0 flex-1 bg-transparent outline-none placeholder:text-wa-table-cell"
            aria-label={tab === "blocks" ? t("Search blocks") : tab === "components" ? t("Search components") : t("Search patterns")}
            placeholder={t("Search")}
            onkeydown={(event) => {
              // Enter picks the first match instead of submitting the entry form.
              if (event.key === "Enter") {
                event.preventDefault()
                if (tab === "blocks" && found[0]) onpick(found[0].name)
                else if (tab === "components" && filteredComponents[0])
                  onpick(filteredComponents[0].name, defaultsOf(filteredComponents[0]))
              }
              if (event.key === "Escape") onclose()
            }}
          />
        </label>
        {#if tab === "components"}
          <div class="flex items-center justify-between gap-2">
            <span class="text-admin-xs font-medium uppercase text-wa-table-cell">{t("Components")}</span>
            <button type="button" class="h-8 rounded-xs border border-wa-control px-2 text-admin font-medium hover:text-primary focus-visible:shadow-wa-focus" onclick={() => {
              editingComponent = null
              editorOpen = true
            }}>{t("New component")}</button>
          </div>
          {#if filteredComponents.length === 0}
            <p class="py-4 text-center text-wa-table-cell">{t("No components found.")}</p>
          {:else}
            <ul class="flex flex-col gap-2" aria-label={t("Components")}>
              {#each filteredComponents as component (component.name)}
                <li class="group relative flex items-stretch">
                  <button
                    type="button"
                    class="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-xs border border-wa-nav-tab px-3 pe-3 text-start group-hover:pe-10 hover:text-primary focus-visible:shadow-wa-focus"
                    draggable={site}
                    ondragstart={(event) =>
                      startInserterDrag(event, { type: component.name, attrs: defaultsOf(component) })}
                    onclick={() => onpick(component.name, defaultsOf(component))}
                  >
                    <span class="min-w-0 flex-1 truncate font-medium">{component.label}</span>
                    <span class="truncate font-mono text-admin-xs text-wa-table-cell">{component.name}</span>
                    <span
                      class="flex size-5 shrink-0 items-center justify-center rounded-xs border border-wa-nav-tab font-mono text-admin-xs font-semibold text-wa-control"
                      title={component.overriddenBy ? `Overridden by ${component.overriddenBy}` : component.source === "compiled" ? "Deployed component" : "Template component"}
                    >{component.overriddenBy || component.source === "compiled" ? "D" : "T"}</span>
                  </button>
                  {#if component.source === "template" && component.hasSource !== false}
                    <button
                      type="button"
                      aria-label={t("Edit source")}
                      title={t("Edit source")}
                      class="absolute end-1 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-xs bg-card text-wa-control opacity-0 hover:text-primary focus-visible:opacity-100 focus-visible:shadow-wa-focus group-hover:opacity-100"
                      onclick={() => {
                        editingComponent = component.name
                        editorOpen = true
                      }}
                    ><Pencil size={18} strokeWidth={1.5} /></button>
                  {/if}
                </li>
              {/each}
            </ul>
          {/if}
        {:else if tab === "patterns"}
          {#if site && onpattern}
            {#if filteredPatterns.length === 0 && filteredSavedPatterns.length === 0}
              <p class="py-4 text-center text-wa-table-cell">{t("No patterns found.")}</p>
            {:else}
              {#if filteredSavedPatterns.length > 0}
                <div class="flex flex-col gap-[19px]">
                  <h3 class="text-admin-xs font-medium uppercase text-wa-table-cell">{t("Saved patterns")}</h3>
                  <ul class="grid grid-cols-2" aria-label={t("Patterns")}>
                    {#each filteredSavedPatterns as pattern (pattern.id)}
                      {@const Icon = pattern.synced ? Bookmark : LayoutTemplate}
                      <li>
                        <button
                          type="button"
                          class="flex h-[93px] w-full flex-col items-center justify-center gap-3.5 rounded-xs px-2 text-center text-admin font-medium text-wa-control hover:text-primary focus-visible:shadow-wa-focus"
                          draggable={site}
                          ondragstart={(event) => startInserterDrag(event, savedPatternDrag(pattern))}
                          onclick={() =>
                            pattern.synced
                              ? onpick("core/ref", { ref: pattern.id })
                              : onblocks?.(pattern.content)}
                          title={pattern.description || (pattern.synced ? t("Synced section") : t("Section"))}
                        >
                          <Icon size={24} strokeWidth={1.5} />
                          <span class="max-w-full truncate">{pattern.title}</span>
                        </button>
                      </li>
                    {/each}
                  </ul>
                </div>
              {/if}
              {#if filteredPatterns.length > 0}
                <div class="flex flex-col gap-[19px]">
                  <h3 class="text-admin-xs font-medium uppercase text-wa-table-cell">{t("Sections")}</h3>
                  <ul class="grid grid-cols-2" aria-label={t("Patterns")}>
                    {#each filteredPatterns as pattern (pattern.id)}
                      {@const Icon = SECTION_ICONS[pattern.id]}
                      <li>
                        <button
                          type="button"
                          class="flex h-[93px] w-full flex-col items-center justify-center gap-3.5 rounded-xs px-2 text-center text-admin font-medium text-wa-control hover:text-primary focus-visible:shadow-wa-focus"
                          title={t("Composition")}
                          draggable={site}
                          ondragstart={(event) =>
                            startInserterDrag(event, { section: pattern.id })}
                          onclick={() => onpattern(pattern.id)}
                        >
                          <Icon size={24} strokeWidth={1.5} />
                          <span class="max-w-full truncate">{t(pattern.name)}</span>
                        </button>
                      </li>
                    {/each}
                  </ul>
                </div>
              {/if}
            {/if}
          {:else}
            <!-- shortcut: no pattern library yet (docs/07 §5.7); the tab says so until patterns land. -->
            <p class="py-4 text-center text-wa-table-cell">{t("No patterns found.")}</p>
          {/if}
        {:else}
          <div class="mt-0.5 flex flex-col gap-4">
            {#each groups as group (group.id)}
              <div class="flex flex-col gap-[19px]">
                <h3 class="text-admin-xs font-medium uppercase text-wa-table-cell">{t(group.label)}</h3>
                <BlockButtons blocks={group.blocks} {onpick} draggable={site} />
              </div>
            {:else}
              <p class="text-muted-foreground">{t("No blocks found.")}</p>
            {/each}
          </div>
        {/if}
      </div>
    {/if}
  </div>
</section>
{#if editorOpen}<ComponentEditorModal editName={editingComponent} onclose={() => (editorOpen = false)} />{/if}
