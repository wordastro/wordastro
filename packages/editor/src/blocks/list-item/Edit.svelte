<script lang="ts">
import { type BlockNode, toPlainText, type RichText as Value } from "@wa/blocks"
import BlockList from "../../canvas/BlockList.svelte"
import { getEditorContext } from "../../context.ts"
import RichText from "../../rich-text/RichText.svelte"
import { locate } from "../../state/tree.ts"
import { textHandlers } from "../text.ts"

let { node }: { node: BlockNode } = $props()
const context = getEditorContext()
const { store, t } = context
const handlers = $derived(textHandlers(context, node._key, "core/list-item"))

/** Enter in an empty item leaves the list: the item goes, a paragraph follows the list. */
function onenter() {
  const list = locate(store.blocks, node._key)?.parent ?? null
  if (!list || toPlainText(node.attrs.text as Value) !== "") return handlers.onenter()
  store.remove(node._key)
  store.insert("core/paragraph", store.placeFor("core/paragraph", list))
}
</script>

<RichText
  key={node._key}
  value={node.attrs.text as Value}
  label={t("List item")}
  onchange={handlers.onchange}
  onbackspaceempty={handlers.onbackspaceempty}
  {onenter}
/>
{#if node.children?.length}
  <BlockList blocks={node.children} parent={node} />
{/if}
