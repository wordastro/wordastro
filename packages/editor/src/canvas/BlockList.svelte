<script lang="ts">
import type { BlockNode } from "@wa/blocks"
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
const { store, t } = getEditorContext()
const child = $derived(parent?._type === "core/list" ? "core/list-item" : "core/paragraph")
</script>

{#each blocks as node (node._key)}
  <BlockItem {node} {as} />
{/each}
{#if blocks.length === 0 && store.accepts(parent?._key ?? null, child)}
  <button
    type="button"
    class="rounded-sm px-1 text-start text-admin text-muted-foreground hover:text-foreground focus-visible:shadow-wa-focus"
    onclick={() => store.insert(child, { parent: parent?._key ?? null, index: 0 })}
  >
    {t("Type / to choose a block")}
  </button>
{/if}
