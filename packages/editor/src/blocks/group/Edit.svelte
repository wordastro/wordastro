<script lang="ts">
import type { BlockNode } from "@wa/blocks"
import BlockList from "../../canvas/BlockList.svelte"

let { node }: { node: BlockNode } = $props()
</script>

<div class="flex flex-col gap-3 rounded-sm border border-dashed border-border p-3">
  <BlockList blocks={node.children ?? []} parent={node} />
</div>
