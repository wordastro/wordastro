<script lang="ts">
// Document overview (docs/07 §4.1): the block tree; choosing an item selects and focuses it.
import type { BlockNode } from "@wa/blocks"
import { getEditorContext } from "../context.ts"
import { blockIcon } from "../icons.ts"
import PanelHeader from "./PanelHeader.svelte"

let { onclose }: { onclose: () => void } = $props()
const { store, t } = getEditorContext()

function choose(key: string) {
  store.select(key)
  store.focusKey = key
}
</script>

{#snippet tree(blocks: BlockNode[])}
  {#each blocks as node (node._key)}
    {@const definition = store.registry.get(node._type)}
    {@const Icon = blockIcon(definition?.icon)}
    <li>
      <button
        type="button"
        aria-current={store.selected === node._key || undefined}
        class="flex h-9 w-full items-center gap-1.5 rounded-xs px-2 text-start text-admin hover:text-primary focus-visible:shadow-wa-focus aria-[current]:bg-primary aria-[current]:text-primary-foreground"
        onclick={() => choose(node._key)}
      >
        <Icon size={24} strokeWidth={1.5} />
        {t(definition?.title ?? node._type)}
      </button>
      {#if node.children?.length}
        <ul class="flex flex-col ps-6">{@render tree(node.children)}</ul>
      {/if}
    </li>
  {/each}
{/snippet}

<nav aria-label={t("Document overview")} class="flex h-full flex-col">
  <PanelHeader title={t("List View")} {onclose} />
  <div class="overflow-y-auto p-2">
    {#if store.blocks.length}
      <ul class="flex flex-col">{@render tree(store.blocks)}</ul>
    {:else}
      <p class="p-2 text-admin text-muted-foreground">{t("No blocks yet.")}</p>
    {/if}
  </div>
</nav>
