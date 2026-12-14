<script lang="ts">
import type { BlockNode } from "@wa/blocks"
import { Plus } from "@wa/icons/svelte"
import { getEditorContext } from "../context.ts"
import BlockItem from "./BlockItem.svelte"

interface Props {
  blocks: BlockNode[]
  /** The container these blocks sit in; `null` for the top level. */
  parent?: BlockNode | null
  /** Wrapper element per block (`li` inside lists). */
  as?: string
}

let { blocks, parent = null, as = "div" }: Props = $props()
const { store, t, openInserter } = getEditorContext()
const child = $derived(parent?._type === "core/list" ? "core/list-item" : "core/paragraph")
</script>

{#each blocks as node (node._key)}
  <BlockItem {node} {as} />
{/each}
{#if blocks.length === 0 && store.accepts(parent?._key ?? null, child)}
  <div class="flex items-center gap-2">
    <button
      type="button"
      class="flex-1 rounded-sm text-start text-muted-foreground focus-visible:shadow-wa-focus"
      onclick={() => store.insert(child, { parent: parent?._key ?? null, index: 0 })}
    >
      {t("Type / to choose a block")}
    </button>
    {#if parent === null}
      <button
        type="button"
        aria-label={t("Add block")}
        class="flex size-6 items-center justify-center rounded-xs bg-wa-control text-white focus-visible:shadow-wa-focus"
        onclick={() => openInserter()}
      >
        <Plus size={20} />
      </button>
    {/if}
  </div>
{/if}
