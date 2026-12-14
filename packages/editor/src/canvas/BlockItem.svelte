<script lang="ts">
import type { BlockNode, RichText } from "@wa/blocks"
import { editFor } from "../blocks/index.ts"
import { getEditorContext } from "../context.ts"
import { findBlock, type Place } from "../state/tree.ts"
import BlockToolbar from "./BlockToolbar.svelte"
import QuickInserter from "./QuickInserter.svelte"
import SlashMenu from "./SlashMenu.svelte"

interface Props {
  node: BlockNode
  as?: string
  /** Its place at the top level, where the "+" between blocks and spotlight apply. */
  place?: Place | null
}

let { node, as = "div", place = null }: Props = $props()
const { store, issues, t, slash, prefs } = getEditorContext()
const Edit = $derived(editFor(node._type).component)
const selected = $derived(store.selected === node._key)
const errors = $derived(issues.get(node._key) ?? [])
// Spotlight keeps the top-level block that holds the selection at full strength.
const lit = $derived(
  selected || Boolean(store.selected && findBlock(node.children ?? [], store.selected)),
)
const empty = $derived(
  node._type === "core/paragraph" &&
    !(node.attrs.text as RichText | undefined)?.spans?.some((span) => span.text),
)
let drop = $state<"before" | "after" | null>(null)

function dragover(event: DragEvent) {
  const key = store.dragging
  if (!key || key === node._key || store.parentOf(key) !== store.parentOf(node._key)) return
  event.preventDefault()
  event.stopPropagation()
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
  drop = event.clientY < box.top + box.height / 2 ? "before" : "after"
}
</script>

<!-- Focus inside a block selects it; the innermost block wins. Like the reference, no outline on
     hover or selection; only blocks with save errors get one. -->
<svelte:element
  this={as}
  data-block={node._key}
  data-type={node._type}
  aria-invalid={errors.length > 0 || undefined}
  class="relative rounded-sm outline-offset-4 transition-opacity {errors.length ? 'outline outline-1 outline-destructive' : ''} {place && !lit ? 'group-data-[spotlight]/canvas:opacity-30' : ''}"
  onfocusin={(event: FocusEvent) => {
    event.stopPropagation()
    store.select(node._key)
  }}
  ondragover={dragover}
  ondragleave={() => (drop = null)}
  ondrop={(event: DragEvent) => {
    event.preventDefault()
    event.stopPropagation()
    if (store.dragging && drop) store.drop(store.dragging, node._key, drop === "after")
    store.dragging = null
    drop = null
  }}
>
  {#if drop}
    <span aria-hidden="true" class="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-primary {drop === 'before' ? '-top-2.5' : '-bottom-2.5'}"></span>
  {/if}
  {#if place && place.index > 0}
    <!-- The "+" between blocks shows on hover, as in the reference. -->
    <div class="absolute inset-x-0 -top-5 z-10 flex h-5 items-center justify-center opacity-0 hover:opacity-100 focus-within:opacity-100">
      <QuickInserter target={place} />
    </div>
  {/if}
  {#if selected && slash.key !== node._key && !prefs.values.topToolbar}
    <BlockToolbar {node} />
  {/if}
  <Edit {node} />
  {#if place && empty && slash.key !== node._key}
    <QuickInserter target={node._key} class="absolute end-0 top-1" />
  {/if}
  {#if slash.key === node._key}
    <SlashMenu key={node._key} />
  {/if}
  {#each errors as message}
    <p role="alert" class="mt-1 font-sans text-admin text-destructive">{t(message)}</p>
  {/each}
</svelte:element>
