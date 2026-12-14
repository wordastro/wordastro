<script lang="ts">
import type { BlockNode } from "@wa/blocks"
import { getEditorContext } from "../../context.ts"

let { node }: { node: BlockNode } = $props()
const { t } = getEditorContext()
// Unregistered types arrive either wrapped by validateDocument or raw after a rejected save.
const name = $derived(String(node._type === "core/missing" ? node.attrs.originalType : node._type))
</script>

<!-- Focusable so the block can be selected, moved or removed; its content is read-only. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div tabindex="0" class="rounded-md border border-dashed border-border bg-muted p-3 text-admin text-muted-foreground">
  {t("This block belongs to {name}", { name })}
</div>
