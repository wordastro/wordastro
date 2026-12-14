<script lang="ts">
import type { BlockNode } from "@wa/blocks"
import { getEditorContext, LABEL } from "../../context.ts"

let { node }: { node: BlockNode } = $props()
const { store, t } = getEditorContext()
</script>

<label class={LABEL} for="html-{node._key}">
  {t("HTML")}
  <textarea
    id="html-{node._key}"
    rows="6"
    spellcheck="false"
    class="w-full rounded-md border border-input bg-card p-2 font-mono text-admin outline-none focus-visible:border-primary focus-visible:shadow-wa-focus"
    value={String(node.attrs.content ?? "")}
    oninput={(event) => store.setAttrs(node._key, { content: event.currentTarget.value }, `html:${node._key}`)}
  ></textarea>
</label>
