<script lang="ts">
import type { Snippet } from "svelte"
import PostPopover from "./PostPopover.svelte"

interface Props {
  name: string
  label: string
  value: string
  title?: string
  closeLabel: string
  children?: Snippet
}

let { name, label, value, title, closeLabel, children }: Props = $props()
const id = $derived(`post-${name}`)
const heading = $derived(title ?? label)
</script>

<div class="[anchor-name:--wa-post] [anchor-scope:--wa-post]">
  <div id={`${id}-row`} class="grid min-h-8 grid-cols-[102px_minmax(0,1fr)] items-center">
    <span id={`${id}-label`}>{label}</span>
    <div class="flex min-w-0">
      <button
        type="button"
        popovertarget={id}
        aria-describedby={`${id}-label`}
        class="flex h-8 min-w-0 items-center rounded-xs px-3 text-primary hover:bg-primary/5 focus-visible:shadow-wa-focus"
      >
        <span data-value class="truncate">{value}</span>
      </button>
    </div>
  </div>
  <PostPopover {id} title={heading} {closeLabel}>
    {#if children}{@render children()}{/if}
  </PostPopover>
</div>
