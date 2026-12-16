<script lang="ts">
import { X } from "@wa/icons/svelte"
import type { Snippet } from "svelte"

interface Props {
  id: string
  title: string
  closeLabel: string
  children?: Snippet
}

let { id, title, closeLabel, children }: Props = $props()
</script>

<div
  {id}
  popover="auto"
  role="dialog"
  aria-label={title}
  class="m-0 max-h-[80dvh] w-80 flex-col gap-4 overflow-y-auto border border-wa-nav-tab bg-card p-4 text-admin text-wa-control shadow-md [inset:auto] [position-anchor:--wa-post] [top:anchor(top)] [inset-inline-end:calc(anchor(start)_+_36px)] open:flex"
>
  <div class="flex h-6 items-center justify-between gap-2">
    <h2 class="font-semibold">{title}</h2>
    <button
      type="button"
      popovertarget={id}
      popovertargetaction="hide"
      aria-label={closeLabel}
      class="flex size-6 items-center justify-center rounded-xs hover:text-primary focus-visible:shadow-wa-focus"
    >
      <X size={20} aria-hidden="true" />
    </button>
  </div>
  {@render children?.()}
</div>
