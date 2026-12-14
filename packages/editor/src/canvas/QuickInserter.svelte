<script lang="ts">
// The canvas "+" (end of the content, between blocks) and its quick inserter popover, as in the
// reference: a search, the first six matching blocks and "Browse all" for the full inserter.
import { Plus, Search, X } from "@wa/icons/svelte"
import { cn } from "@wa/ui/lib/utils"
import { tick } from "svelte"
import { getEditorContext } from "../context.ts"
import BlockButtons from "../panels/BlockButtons.svelte"
import { searchBlocks } from "../panels/search.ts"
import type { Place } from "../state/tree.ts"

interface Props {
  /** A block key to replace (an empty paragraph) or the place for the new block. */
  target: string | Place
  class?: string
}

let { target, class: klass = "" }: Props = $props()
const { store, t, openInserter } = getEditorContext()
let open = $state(false)
let query = $state("")
let search = $state<HTMLInputElement>()
const id = $props.id()
// The popover is fixed and anchored to the button so the canvas neither clips nor scrolls it.
const anchor = `--wa-quick-${id}`

const parent = $derived(typeof target === "string" ? store.parentOf(target) : target.parent)
const found = $derived(
  searchBlocks(store.registry, t, query, (type) => store.accepts(parent, type)).slice(0, 6),
)

async function toggle() {
  open = !open
  query = ""
  await tick()
  search?.focus()
}

function pick(type: string) {
  open = false
  if (typeof target === "string" && store.get(target)) store.replaceWith(target, type)
  else if (typeof target !== "string") store.insert(type, target)
}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class={cn("relative flex", klass)}
  onfocusout={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) open = false
  }}
  onkeydown={(event) => {
    if (event.key === "Escape" && open) {
      event.stopPropagation()
      event.preventDefault()
      open = false
    }
  }}
>
  <button
    type="button"
    aria-label={t("Add block")}
    aria-expanded={open}
    aria-controls={id}
    style:anchor-name={anchor}
    class="flex size-6 items-center justify-center rounded-xs bg-wa-control text-white focus-visible:shadow-wa-focus aria-expanded:bg-primary"
    onclick={toggle}
  >
    {#if open}<X size={20} />{:else}<Plus size={20} />{/if}
  </button>
  {#if open}
    <div
      {id}
      role="dialog"
      aria-label={t("Quick inserter")}
      style:position-anchor={anchor}
      class="fixed z-30 [top:calc(anchor(bottom)_+_14px)] [inset-inline-start:anchor(start)] flex w-[350px] flex-col border border-wa-nav-tab bg-card font-sans text-admin text-wa-control shadow-md"
    >
      <div class="p-4">
        <label class="flex h-10 items-center gap-2 rounded-xs border border-wa-control px-3 focus-within:border-primary focus-within:shadow-wa-focus">
          <Search size={20} strokeWidth={1.5} aria-hidden="true" />
          <input
            bind:this={search}
            bind:value={query}
            type="search"
            class="min-w-0 flex-1 bg-transparent outline-none placeholder:text-wa-table-cell"
            aria-label={t("Search blocks")}
            placeholder={t("Search")}
            onkeydown={(event) => {
              if (event.key !== "Enter") return
              event.preventDefault()
              if (found[0]) pick(found[0].name)
            }}
          />
        </label>
      </div>
      <div class="px-4 pt-[21px] pb-3.5">
        {#if found.length}
          <BlockButtons blocks={found} onpick={pick} />
        {:else}
          <p class="py-4 text-center text-wa-table-cell">{t("No blocks found.")}</p>
        {/if}
      </div>
      <button
        type="button"
        class="flex h-10 items-center justify-center bg-wa-control font-semibold text-white focus-visible:shadow-wa-focus"
        onclick={() => {
          open = false
          openInserter(target)
        }}
      >
        {t("Browse all")}
      </button>
    </div>
  {/if}
</div>
