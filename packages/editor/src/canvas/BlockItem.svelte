<script lang="ts">
import type { BlockNode } from "@wa/blocks"
import { editFor } from "../blocks/index.ts"
import { getEditorContext } from "../context.ts"

let { node, as = "div" }: { node: BlockNode; as?: string } = $props()
const { store, issues, t } = getEditorContext()
const Edit = $derived(editFor(node._type).component)
const selected = $derived(store.selected === node._key)
const errors = $derived(issues.get(node._key) ?? [])
</script>

<!-- Focus inside a block selects it; the innermost block wins. -->
<svelte:element
  this={as}
  data-block={node._key}
  data-type={node._type}
  aria-invalid={errors.length > 0 || undefined}
  class="relative rounded-sm outline-offset-4 {selected ? 'outline outline-1 outline-primary' : ''} {errors.length ? 'outline outline-1 outline-destructive' : ''}"
  onfocusin={(event: FocusEvent) => {
    event.stopPropagation()
    store.select(node._key)
  }}
>
  <Edit {node} />
  {#each errors as message}
    <p role="alert" class="mt-1 text-admin text-destructive">{t(message)}</p>
  {/each}
</svelte:element>
