<script lang="ts">
// Inline block menu under a paragraph that starts with "/"; keys are handled in blocks/text.ts.
import { slashMatches } from "../blocks/text.ts"
import { getEditorContext } from "../context.ts"
import { blockIcon } from "../icons.ts"

let { key }: { key: string } = $props()
const context = getEditorContext()
const { store, t, slash } = context
const found = $derived(slashMatches(context, key))

const keep = (event: MouseEvent) => event.preventDefault()
function choose(type: string) {
  slash.close()
  store.replaceWith(key, type)
}
</script>

{#if found.length}
  <div
    role="listbox"
    aria-label={t("Blocks")}
    class="absolute top-full start-0 z-30 mt-1 flex w-64 flex-col border border-wa-control bg-card p-2 font-sans text-admin text-wa-control"
  >
    {#each found as block, index (block.name)}
      {@const Icon = blockIcon(block.icon)}
      <button
        type="button"
        role="option"
        aria-selected={index === slash.index}
        tabindex="-1"
        class="flex h-9 items-center gap-2 rounded-sm px-2 text-start aria-selected:bg-primary aria-selected:text-primary-foreground hover:text-primary aria-selected:hover:text-primary-foreground"
        onmousedown={keep}
        onclick={() => choose(block.name)}
      >
        <Icon size={24} strokeWidth={1.5} />
        {t(block.title)}
      </button>
    {/each}
  </div>
{/if}
