<script lang="ts">
// Document overview (docs/07 §4.1): the block tree; choosing an item selects and focuses it.
import type { BlockNode } from "@wa/blocks"
import { getEditorContext } from "../context.ts"

const { store, t } = getEditorContext()

function choose(key: string) {
  store.select(key)
  store.focusKey = key
}
</script>

{#snippet tree(blocks: BlockNode[])}
  <ul class="flex flex-col gap-0.5 ps-3 first:ps-0">
    {#each blocks as node (node._key)}
      <li>
        <button
          type="button"
          aria-current={store.selected === node._key || undefined}
          class="w-full rounded-sm px-2 py-1 text-start text-admin hover:bg-accent focus-visible:shadow-wa-focus aria-[current]:bg-accent aria-[current]:font-medium"
          onclick={() => choose(node._key)}
        >
          {t(store.registry.get(node._type)?.title ?? node._type)}
        </button>
        {#if node.children?.length}
          {@render tree(node.children)}
        {/if}
      </li>
    {/each}
  </ul>
{/snippet}

<nav aria-label={t("Document overview")} class="p-3">
  {#if store.blocks.length}
    {@render tree(store.blocks)}
  {:else}
    <p class="text-admin text-muted-foreground">{t("No blocks yet.")}</p>
  {/if}
</nav>
