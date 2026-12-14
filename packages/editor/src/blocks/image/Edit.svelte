<script lang="ts">
import { type BlockNode, isSafeHref } from "@wa/blocks"
import { FIELD, getEditorContext, LABEL } from "../../context.ts"

let { node }: { node: BlockNode } = $props()
const { store, t } = getEditorContext()
const url = $derived(String(node.attrs.url ?? ""))
const id = $derived(`image-${node._key}`)
// shortcut: a URL field instead of the media library picker (docs/07 §5.2); add the picker with the Media tab.
const set = (attrs: Record<string, unknown>) =>
  store.setAttrs(node._key, attrs, `image:${node._key}`)
</script>

<figure class="flex flex-col gap-2">
  {#if url && isSafeHref(url)}
    <img src={url} alt={String(node.attrs.alt ?? "")} class="h-auto max-w-full" />
  {/if}
  <label class={LABEL} for="{id}-url">
    {t("Image URL")}
    <input id="{id}-url" class={FIELD} type="url" value={url} oninput={(event) => set({ url: event.currentTarget.value || undefined })} />
  </label>
  <label class={LABEL} for="{id}-alt">
    {t("Alternative text")}
    <input id="{id}-alt" class={FIELD} value={String(node.attrs.alt ?? "")} oninput={(event) => set({ alt: event.currentTarget.value })} />
  </label>
</figure>
