<script lang="ts">
// Editor top bar (docs/07 §4.1). Save and publish submit the surrounding entry form.
import Button from "@wa/ui/svelte/Button"
import { getEditorContext } from "./context.ts"

interface Props {
  left: "inserter" | "list" | null
  ontoggle: (panel: "inserter" | "list") => void
  previewUrl: string | null
  published: boolean
  canPublish: boolean
}

let { left, ontoggle, previewUrl, published, canPublish }: Props = $props()
const { store, t } = getEditorContext()
</script>

<div role="toolbar" aria-label={t("Editor toolbar")} class="flex flex-wrap items-center gap-1 border-b border-border p-2">
  <Button type="button" variant={left === "inserter" ? "default" : "outline"} size="sm" aria-pressed={left === "inserter"} aria-label={t("Block inserter")} onclick={() => ontoggle("inserter")}>
    +
  </Button>
  <Button type="button" variant="ghost" size="sm" disabled={!store.canUndo} onclick={() => store.undo()}>{t("Undo")}</Button>
  <Button type="button" variant="ghost" size="sm" disabled={!store.canRedo} onclick={() => store.redo()}>{t("Redo")}</Button>
  <Button type="button" variant="ghost" size="sm" aria-pressed={left === "list"} onclick={() => ontoggle("list")}>
    {t("Document overview")}
  </Button>
  <span class="flex-1"></span>
  {#if !published}
    <Button type="submit" name="do" value="save" variant="outline" size="sm">{t("Save Draft")}</Button>
  {/if}
  {#if previewUrl}
    <Button href={previewUrl} target="_blank" rel="noopener" variant="outline" size="sm">{t("Preview")}</Button>
  {/if}
  {#if published}
    <Button type="submit" name="do" value="save" size="sm">{t("Update")}</Button>
  {:else if canPublish}
    <Button type="submit" name="do" value="publish" size="sm">{t("Publish")}</Button>
  {:else}
    <Button type="submit" name="do" value="save" size="sm">{t("Save")}</Button>
  {/if}
</div>
