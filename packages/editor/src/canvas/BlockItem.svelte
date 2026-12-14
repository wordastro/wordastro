<script lang="ts">
import type { BlockNode } from "@wa/blocks"
import { editFor } from "../blocks/index.ts"
import { getEditorContext } from "../context.ts"
import BlockToolbar from "./BlockToolbar.svelte"
import SlashMenu from "./SlashMenu.svelte"

let { node, as = "div" }: { node: BlockNode; as?: string } = $props()
const { store, issues, t, slash } = getEditorContext()
const Edit = $derived(editFor(node._type).component)
const selected = $derived(store.selected === node._key)
const errors = $derived(issues.get(node._key) ?? [])
</script>

<!-- Focus inside a block selects it; the innermost block wins. Like the reference, no outline on
     hover or selection; only blocks with save errors get one. -->
<svelte:element
  this={as}
  data-block={node._key}
  data-type={node._type}
  aria-invalid={errors.length > 0 || undefined}
  class="relative rounded-sm outline-offset-4 {errors.length ? 'outline outline-1 outline-destructive' : ''}"
  onfocusin={(event: FocusEvent) => {
    event.stopPropagation()
    store.select(node._key)
  }}
>
  {#if selected && slash.key !== node._key}
    <BlockToolbar {node} />
  {/if}
  <Edit {node} />
  {#if slash.key === node._key}
    <SlashMenu key={node._key} />
  {/if}
  {#each errors as message}
    <p role="alert" class="mt-1 font-sans text-admin text-destructive">{t(message)}</p>
  {/each}
</svelte:element>
