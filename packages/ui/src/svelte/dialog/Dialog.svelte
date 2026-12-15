<script lang="ts">
// Thin Svelte wrapper around the same @data-slot/dialog controller used by the Astro Dialog.
import { createDialog } from "@data-slot/dialog"
import { onMount, type Snippet } from "svelte"

interface Props {
  open?: boolean
  onopenchange?: (open: boolean) => void
  class?: string
  title: string
  children: Snippet
  closeLabel?: string
}

let {
  open = false,
  onopenchange,
  class: className = "",
  title,
  children,
  closeLabel = "Close",
}: Props = $props()
let root = $state<HTMLDivElement | null>(null)
let controller: ReturnType<typeof createDialog> | null = null

const contentClass = [
  "bg-card data-open:animate-in data-closed:animate-out data-closed:fade-out-0 data-open:fade-in-0 data-closed:zoom-out-95 data-open:zoom-in-95",
  "fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2", // admin-ui-allow-physical: direction-neutral centering
  "z-50 grid w-full max-w-[calc(100%-2rem)] gap-4 rounded-wa-card border border-border p-6 text-admin text-card-foreground shadow-wa-flyout outline-none duration-100 sm:max-w-md",
].join(" ")

onMount(() => {
  if (!root) return
  controller = createDialog(root, {
    defaultOpen: open,
    onOpenChange: (next: boolean) => {
      open = next
      onopenchange?.(next)
    },
  })
  return () => controller?.destroy()
})

$effect(() => {
  if (!controller) return
  if (open && !controller.isOpen) controller.open()
  else if (!open && controller.isOpen) controller.close()
})
</script>

<div data-slot="dialog" bind:this={root} class={className}>
  <div data-slot="dialog-portal" class="z-50 isolate absolute">
    <div
      hidden
      data-slot="dialog-overlay"
      class="data-open:animate-in data-closed:animate-out data-closed:fade-out-0 data-open:fade-in-0 bg-black/10 duration-100 supports-backdrop-filter:backdrop-blur-xs fixed inset-0 isolate z-50"
    ></div>
    <div hidden data-slot="dialog-content" class={contentClass}>
      <div data-slot="dialog-header" class="flex flex-col gap-2">
        <div data-slot="dialog-title" role="heading" aria-level={2} class="text-admin-lg leading-snug font-semibold text-wa-heading">
          {title}
        </div>
      </div>
      {@render children()}
      <button
        type="button"
        data-slot="dialog-close"
        data-dialog-close
        aria-label={closeLabel}
        class="absolute top-4 end-4 inline-flex items-center gap-2 text-wa-table-cell hover:text-primary focus-visible:shadow-wa-focus"
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" class="size-5">
          <path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M18 6L6 18M6 6l12 12"></path>
        </svg>
        <span class="sr-only">{closeLabel}</span>
      </button>
    </div>
  </div>
</div>
