<script lang="ts">
// Block inserter (docs/07 §4.3): search over titles and keywords, grouped by category.
import { Search } from "@wa/icons/svelte"
import { onMount } from "svelte"
import { getEditorContext } from "../context.ts"
import { blockIcon } from "../icons.ts"
import { CATEGORIES } from "../labels.ts"
import PanelHeader from "./PanelHeader.svelte"
import { searchBlocks } from "./search.ts"

let { onpick, onclose }: { onpick: (type: string) => void; onclose: () => void } = $props()
const { store, t } = getEditorContext()
let query = $state("")
let search: HTMLInputElement

const found = $derived(searchBlocks(store.registry, t, query))
const groups = $derived(
  CATEGORIES.map((category) => ({
    ...category,
    blocks: found.filter((block) => block.category === category.id),
  })).filter((group) => group.blocks.length > 0),
)

onMount(() => search.focus())
</script>

<section aria-label={t("Block inserter")} class="flex h-full flex-col">
  <PanelHeader title={t("Blocks")} {onclose} />
  <div class="flex flex-col gap-4 overflow-y-auto p-4">
    <label class="flex h-10 items-center gap-2 rounded-xs border border-wa-control px-3 text-admin focus-within:shadow-wa-focus">
      <Search size={20} strokeWidth={1.5} aria-hidden="true" />
      <input
        bind:this={search}
        bind:value={query}
        type="search"
        class="min-w-0 flex-1 bg-transparent outline-none placeholder:text-wa-table-cell"
        aria-label={t("Search blocks")}
        placeholder={t("Search")}
        onkeydown={(event) => {
          // Enter picks the first match instead of submitting the entry form.
          if (event.key === "Enter") {
            event.preventDefault()
            if (found[0]) onpick(found[0].name)
          }
          if (event.key === "Escape") onclose()
        }}
      />
    </label>
    <div class="flex flex-col gap-4">
      {#each groups as group (group.id)}
        <div class="flex flex-col gap-4">
          <h3 class="text-admin-xs font-medium uppercase text-wa-table-cell">{t(group.label)}</h3>
          <ul class="grid grid-cols-3">
            {#each group.blocks as block (block.name)}
              {@const Icon = blockIcon(block.icon)}
              <li>
                <button
                  type="button"
                  class="flex h-[93px] w-full flex-col items-center justify-center gap-3 rounded-xs px-1 text-admin font-medium text-wa-control hover:text-primary focus-visible:shadow-wa-focus"
                  onclick={() => onpick(block.name)}
                >
                  <Icon size={24} strokeWidth={1.5} />
                  {t(block.title)}
                </button>
              </li>
            {/each}
          </ul>
        </div>
      {:else}
        <p class="text-admin text-muted-foreground">{t("No blocks found.")}</p>
      {/each}
    </div>
  </div>
</section>
