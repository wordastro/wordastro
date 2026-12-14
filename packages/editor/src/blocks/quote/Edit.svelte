<script lang="ts">
import type { BlockNode, RichText as Value } from "@wa/blocks"
import BlockList from "../../canvas/BlockList.svelte"
import { getEditorContext } from "../../context.ts"
import RichText from "../../rich-text/RichText.svelte"

let { node }: { node: BlockNode } = $props()
const { store, t } = getEditorContext()
</script>

<blockquote class="flex flex-col gap-2 border-s-4 border-border ps-4">
  <BlockList blocks={node.children ?? []} parent={node} />
  <cite class="text-admin text-muted-foreground">
    <RichText
      key={node._key}
      value={node.attrs.citation as Value | undefined}
      label={t("Citation")}
      placeholder={t("Add citation")}
      onchange={(citation) => store.setAttrs(node._key, { citation }, `citation:${node._key}`)}
    />
  </cite>
</blockquote>
