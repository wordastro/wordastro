<script lang="ts">
import type { BlockNode, RichText as Value } from "@wa/blocks"
import { getEditorContext } from "../../context.ts"
import RichText from "../../rich-text/RichText.svelte"
import { ALIGN, textHandlers } from "../text.ts"

let { node }: { node: BlockNode } = $props()
const context = getEditorContext()
const { t } = context
const handlers = $derived(textHandlers(context, node._key, "core/paragraph"))
</script>

<div class={ALIGN[String(node.attrs.textAlign)] ?? ""}>
  <RichText
    key={node._key}
    value={node.attrs.text as Value}
    label={t("Paragraph")}
    placeholder={t("Type / to choose a block")}
    {...handlers}
  />
</div>
