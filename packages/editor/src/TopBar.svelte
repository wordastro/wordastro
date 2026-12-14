<script lang="ts">
// Editor header (docs/07 §4.1), laid out like the reference: back, inserter, history and list view
// on the start side, the document bar in the middle, save / preview / settings / publish at the end.
// Save and publish submit the surrounding entry form.
import {
  ChevronLeft,
  Laptop,
  PanelRight,
  Plus,
  Redo2,
  TextAlignStart,
  Undo2,
  X,
} from "@wa/icons/svelte"
import Button from "@wa/ui/svelte/Button"
import { getEditorContext } from "./context.ts"

interface Props {
  left: "inserter" | "list" | null
  ontoggle: (panel: "inserter" | "list") => void
  sidebar: boolean
  onsidebar: () => void
  title: string
  entity: string
  back: string | null
  previewUrl: string | null
  published: boolean
  canPublish: boolean
  /** Unsaved changes: "Save draft" turns from gray to the primary colour, as in the reference. */
  dirty: boolean
}

let {
  left,
  ontoggle,
  sidebar,
  onsidebar,
  title,
  entity,
  back,
  previewUrl,
  published,
  canPublish,
  dirty,
}: Props = $props()
const { store, t } = getEditorContext()
const main = "h-8 px-3 text-admin font-semibold"
const icon =
  "flex size-8 items-center justify-center rounded-xs text-wa-control hover:text-primary focus-visible:shadow-wa-focus disabled:text-wa-table-cell disabled:opacity-50 aria-pressed:bg-wa-control aria-pressed:text-white"
</script>

<div role="toolbar" aria-label={t("Editor toolbar")} class="flex h-16 shrink-0 items-center gap-2 border-b border-wa-nav-tab bg-card px-2 text-admin">
  {#if back}
    <a href={back} aria-label={t("Back")} class={icon}><ChevronLeft size={24} strokeWidth={1.5} /></a>
  {/if}
  <button
    type="button"
    aria-label={t("Block inserter")}
    aria-pressed={left === "inserter"}
    class="flex size-8 items-center justify-center rounded-xs bg-primary text-primary-foreground focus-visible:shadow-wa-focus aria-pressed:bg-wa-control"
    onclick={() => ontoggle("inserter")}
  >
    {#if left === "inserter"}<X size={24} strokeWidth={1.5} />{:else}<Plus size={24} strokeWidth={1.5} />{/if}
  </button>
  <button type="button" aria-label={t("Undo")} class={icon} disabled={!store.canUndo} onclick={() => store.undo()}><Undo2 size={24} strokeWidth={1.5} /></button>
  <button type="button" aria-label={t("Redo")} class={icon} disabled={!store.canRedo} onclick={() => store.redo()}><Redo2 size={24} strokeWidth={1.5} /></button>
  <button type="button" aria-label={t("Document overview")} aria-pressed={left === "list"} class={icon} onclick={() => ontoggle("list")}>
    <TextAlignStart size={24} strokeWidth={1.5} />
  </button>
  <div class="flex flex-1 justify-center">
    <span class="flex h-8 w-full max-w-[450px] items-center justify-center truncate rounded-sm bg-background px-3">
      {title.trim() || t("No title")} · {entity}
    </span>
  </div>
  {#if !published}
    <button type="submit" name="do" value="save" class="h-8 px-3 font-medium hover:text-primary focus-visible:shadow-wa-focus {dirty ? 'text-primary' : 'text-wa-table-cell'}">{t("Save draft")}</button>
  {/if}
  {#if previewUrl}
    <a href={previewUrl} target="_blank" rel="noopener" aria-label={t("Preview")} class={icon}><Laptop size={24} strokeWidth={1.5} /></a>
  {:else}
    <button type="button" aria-label={t("Preview")} class={icon} disabled><Laptop size={24} strokeWidth={1.5} /></button>
  {/if}
  <button type="button" aria-label={t("Settings")} aria-pressed={sidebar} class={icon} onclick={onsidebar}><PanelRight size={24} strokeWidth={1.5} /></button>
  {#if published}
    <Button type="submit" name="do" value="save" size="sm" class={main}>{t("Update")}</Button>
  {:else if canPublish}
    <Button type="submit" name="do" value="publish" size="sm" class={main}>{t("Publish")}</Button>
  {:else}
    <Button type="submit" name="do" value="save" size="sm" class={main}>{t("Save")}</Button>
  {/if}
</div>
