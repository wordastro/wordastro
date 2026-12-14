<script lang="ts" module>
import type { Component } from "svelte"

export interface MenuItem {
  label: string
  icon?: Component
  /** Shown at the end of the row, e.g. "Ctrl+Shift+D". */
  shortcut?: string
  /** Draws a divider above the item. */
  divided?: boolean
  onselect: () => void
}
</script>

<script lang="ts">
// Dropdown menu of the block toolbar: a toggle button and a list of menu items below it.
// Escape or leaving the menu closes it; arrow keys move between the items.
import { tick } from "svelte"

interface Props {
  label: string
  icon: Component
  items: MenuItem[]
  /** Small uppercase title over the items ("Transform to"). */
  heading?: string
  class?: string
}

let { label, icon: Icon, items, heading, class: klass = "" }: Props = $props()
let open = $state(false)
let list = $state<HTMLElement>()
const id = $props.id()

async function toggle() {
  open = !open
  await tick()
  list?.querySelector<HTMLElement>("[role=menuitem]")?.focus()
}

function onkeydown(event: KeyboardEvent) {
  if (event.key === "Escape") {
    event.stopPropagation()
    open = false
    return
  }
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return
  event.preventDefault()
  const all = [...(list?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])]
  const at = all.indexOf(document.activeElement as HTMLElement)
  all[(at + (event.key === "ArrowDown" ? 1 : -1) + all.length) % all.length]?.focus()
}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="relative flex"
  onfocusout={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) open = false
  }}
  {onkeydown}
>
  <button
    type="button"
    aria-label={label}
    aria-haspopup="menu"
    aria-expanded={open}
    aria-controls={id}
    class="flex h-12 items-center justify-center text-wa-control hover:text-primary focus-visible:shadow-wa-focus {klass}"
    onclick={toggle}
  >
    <Icon size={24} strokeWidth={1.5} />
  </button>
  {#if open}
    <div
      bind:this={list}
      {id}
      role="menu"
      aria-label={label}
      class="absolute top-full start-0 z-30 mt-px flex min-w-56 flex-col border border-wa-control bg-card p-2 text-admin text-wa-control"
    >
      {#if heading}
        <p class="px-2 pt-1 pb-2 text-admin-xs font-medium uppercase text-wa-table-cell">{heading}</p>
      {/if}
      {#each items as item}
        {#if item.divided}<hr class="-mx-2 my-2 border-wa-control" />{/if}
        <button
          type="button"
          role="menuitem"
          class="flex min-h-8 items-center gap-2 rounded-sm px-2 text-start hover:text-primary focus-visible:shadow-wa-focus"
          onclick={() => {
            open = false
            item.onselect()
          }}
        >
          {#if item.icon}<item.icon size={20} strokeWidth={1.5} />{/if}
          <span class="flex-1">{item.label}</span>
          {#if item.shortcut}<kbd class="font-sans text-admin text-wa-table-cell">{item.shortcut}</kbd>{/if}
        </button>
      {/each}
    </div>
  {/if}
</div>
