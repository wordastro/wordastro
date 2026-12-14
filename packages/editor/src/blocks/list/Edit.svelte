<script lang="ts">
import type { BlockNode } from "@wa/blocks"
import BlockList from "../../canvas/BlockList.svelte"

let { node }: { node: BlockNode } = $props()
const ordered = $derived(node.attrs.ordered === true)
</script>

<svelte:element this={ordered ? "ol" : "ul"} class="ps-6 {ordered ? 'list-decimal' : 'list-disc'}">
  <BlockList blocks={node.children ?? []} parent={node} as="li" />
</svelte:element>
