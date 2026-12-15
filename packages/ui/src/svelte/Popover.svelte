<script lang="ts">
// Bejamas UI popover wrapper for the Svelte editor islands: uses the same data-slot dismiss
// layer (click outside, Escape, iframe blur) and popover surface classes as the Astro Popover.
import { createDismissLayer } from "@data-slot/core"
import type { Snippet } from "svelte"
import { cn } from "../lib/utils"

interface Props {
  open: boolean
  onclose: () => void
  children: Snippet
  label?: string
  class?: string
  /** Elements that should not count as outside clicks (for example the trigger button). */
  ignoreSelector?: string
  side?: "top" | "bottom" | "left" | "right"
  align?: "start" | "center" | "end"
  /** Keep the popover open when focus moves into an iframe (drags handle their own close). */
  ignoreFocusOut?: boolean
}

let {
  open,
  onclose,
  children,
  label,
  class: klass = "",
  ignoreSelector,
  side = "bottom",
  align = "start",
  ignoreFocusOut = false,
}: Props = $props()
let panel = $state<HTMLElement>()

$effect(() => {
  if (!open || !panel) return
  const node = panel
  const cleanup = createDismissLayer({
    root: node,
    isOpen: () => open,
    onDismiss: (details) => {
      if (ignoreFocusOut && details.reason === "focus-out") return
      if (open) onclose()
    },
    closeOnClickOutside: true,
    closeOnEscape: true,
    isInside: (target) => {
      if (target && node.contains(target)) return true
      return Boolean(ignoreSelector && target instanceof Element && target.closest(ignoreSelector))
    },
  })
  return cleanup
})
</script>

<div data-slot="popover" class="contents">
  <div
    bind:this={panel}
    data-slot="popover-content"
    data-state={open ? "open" : "closed"}
    data-side={side}
    data-align={align}
    hidden={!open}
    role="dialog"
    aria-label={label}
    class={cn(
      "bg-popover text-popover-foreground ring-foreground/10 z-50 flex flex-col shadow-md ring-1",
      klass,
    )}
  >
    {@render children()}
  </div>
</div>
