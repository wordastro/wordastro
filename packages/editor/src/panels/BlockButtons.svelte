<script lang="ts">
// The inserter's three-column grid of block buttons (icon over title), shared by the inserter
// panel and the quick inserter.
import type { BlockDefinition } from "@wa/blocks"
import { getEditorContext } from "../context.ts"
import { blockIcon } from "../icons.ts"
import { DRAG_TYPE } from "../site/protocol.ts"

interface Props {
  blocks: BlockDefinition[]
  onpick: (type: string) => void
  /** Items drag onto the site editor canvas (docs/21 §6). */
  draggable?: boolean
}

let { blocks, onpick, draggable = false }: Props = $props()
const { t } = getEditorContext()
</script>

<ul class="grid grid-cols-3">
  {#each blocks as block (block.name)}
    {@const Icon = blockIcon(block.icon)}
    <li>
      <button
        type="button"
        class="flex h-[93px] w-full flex-col items-center justify-center gap-3.5 rounded-xs px-1 text-admin font-medium text-wa-control hover:text-primary focus-visible:shadow-wa-focus"
        onclick={() => onpick(block.name)}
        {draggable}
        ondragstart={(event) => event.dataTransfer?.setData(DRAG_TYPE, JSON.stringify({ type: block.name }))}
      >
        <Icon size={24} strokeWidth={1.5} />
        {t(block.title)}
      </button>
    </li>
  {/each}
</ul>
