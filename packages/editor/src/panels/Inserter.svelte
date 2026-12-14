<script lang="ts">
// Block inserter (docs/07 §4.3) with the reference's Blocks / Patterns / Media tabs: blocks are
// searched over titles and keywords and grouped by category, Media inserts a library image.
import { Search, X } from "@wa/icons/svelte"
import { onMount } from "svelte"
import { getEditorContext } from "../context.ts"
import { CATEGORIES } from "../labels.ts"
import BlockButtons from "./BlockButtons.svelte"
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
}

let { onpick, onclose, initial = "", site = false, accepts }: Props = $props()
const { store, t } = getEditorContext()
// svelte-ignore state_referenced_locally
let query = $state(initial)
let tab = $state<"blocks" | "components" | "patterns" | "media">("blocks")
let search = $state<HTMLInputElement>()
let tablist = $state<HTMLElement>()

const found = $derived(searchBlocks(store.registry, t, query, accepts))
const groups = $derived(
  CATEGORIES.map((category) => ({
    ...category,
    blocks: found.filter((block) => block.category === category.id),
  })).filter((group) => group.blocks.length > 0),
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
              }
              if (event.key === "Escape") onclose()
            }}
          />
        </label>
        {#if tab === "components"}
          <!-- shortcut: the component library (docs/21) is the next piece; until then the tab is empty. -->
          <p class="py-4 text-center text-wa-table-cell">{t("No components found.")}</p>
        {:else if tab === "patterns"}
          <!-- shortcut: no pattern library yet (docs/07 §5.7); the tab says so until patterns land. -->
          <p class="py-4 text-center text-wa-table-cell">{t("No patterns found.")}</p>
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
