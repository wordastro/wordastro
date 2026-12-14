<script lang="ts">
import type { BlockNode, RichText as Value } from "@wa/blocks"
import { getEditorContext } from "../../context.ts"
import RichText from "../../rich-text/RichText.svelte"
import { ALIGN, textHandlers } from "../text.ts"

let { node }: { node: BlockNode } = $props()
const context = getEditorContext()
const { t } = context
const SIZES: Record<number, string> = {
  1: "text-4xl",
  2: "text-3xl",
  3: "text-2xl",
  4: "text-xl",
  5: "text-lg",
  6: "text-base",
}
const level = $derived(Number(node.attrs.level ?? 2))
// Enter after a heading starts a paragraph, as in the reference editor.
const handlers = $derived({
  ...textHandlers(context, node._key, "core/paragraph"),
  ontext: undefined,
  onkey: undefined,
})
</script>

<div class="font-normal {SIZES[level] ?? ''} {ALIGN[String(node.attrs.textAlign)] ?? ''}">
  <RichText key={node._key} value={node.attrs.text as Value} label={t("Heading")} placeholder={t("Heading")} {...handlers} />
</div>
