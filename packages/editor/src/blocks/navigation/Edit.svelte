<script lang="ts">
import type { BlockNode } from "@wa/blocks"
import { getEditorContext } from "../../context.ts"

let { node }: { node: BlockNode } = $props()
const { t } = getEditorContext()
const menu = $derived(String(node.attrs.menuRef ?? "primary"))
const overlay = $derived(String(node.attrs.overlayMenu ?? "mobile"))
</script>

<!-- Focusable so the block can be selected; links are rendered on the site from Menus. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div tabindex="0" class="flex items-center justify-between gap-3 rounded-sm border border-dashed border-border bg-muted px-3 py-2 font-sans text-admin text-muted-foreground">
  <span class="font-semibold text-foreground">{t("Navigation")}</span>
  <span data-overlay={overlay}>{menu}</span>
</div>
