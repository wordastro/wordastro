<script lang="ts">
import { Image, LayoutTemplate } from "@wa/icons/svelte"

interface BlockOption {
  label: string
  type: string
}
interface Props {
  blocks: BlockOption[]
  searchLabel: string
  placeholder: string
  emptyText: string
}

let { blocks, searchLabel, placeholder, emptyText }: Props = $props()
let query = $state("")
const filtered = $derived.by(() => {
  const term = query.trim().toLowerCase()
  return term ? blocks.filter((block) => block.label.toLowerCase().includes(term)) : blocks
})
</script>

<div class="relative flex items-center">
  <span class="pointer-events-none absolute start-3 text-wa-table-cell" aria-hidden="true">
    <svg viewBox="0 0 24 24" class="size-[18px]" fill="none" stroke="currentColor" stroke-width="2">
      <circle cx="11" cy="11" r="7"></circle>
      <path d="m20 20-3.5-3.5"></path>
    </svg>
  </span>
  <input
    type="search"
    placeholder={placeholder}
    aria-label={searchLabel}
    data-block-search
    bind:value={query}
    class="h-10 w-full rounded-xs border border-wa-control bg-card ps-9 pe-3 text-admin text-wa-control placeholder:text-wa-table-cell focus-visible:shadow-wa-focus"
  />
</div>
<ul class="flex flex-col gap-0.5" data-block-list>
  {#each blocks as block (block.type)}
    <li data-block-row data-block-label={block.label} hidden={!filtered.includes(block)}>
      <a
        href={`/wa-admin/appearance/styles?section=blocks&block=${encodeURIComponent(block.type)}`}
        class="flex h-10 items-center gap-3 rounded-xs px-2 text-admin text-wa-control hover:bg-background focus-visible:shadow-wa-focus"
      >
        {#if block.type === "core/image"}
          <Image size={18} aria-hidden="true" class="shrink-0" />
        {:else}
          <LayoutTemplate size={18} aria-hidden="true" class="shrink-0" />
        {/if}
        <span>{block.label}</span>
      </a>
    </li>
  {/each}
</ul>
<p class="text-admin text-wa-table-cell" hidden={filtered.length > 0} data-block-empty>{emptyText}</p>
