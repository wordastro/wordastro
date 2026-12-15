<script lang="ts">
// Editor header (docs/07 §4.1), laid out like the reference: back, inserter, history and list view
// on the start side, the document bar in the middle, save / preview / settings / publish at the end.
// Save and publish submit the surrounding entry form.
import {
  ChevronLeft,
  EllipsisVertical,
  Laptop,
  PanelRight,
  Plus,
  Redo2,
  TextAlignStart,
  Undo2,
  X,
} from "@wa/icons/svelte"
import Button from "@wa/ui/svelte/Button"
import type { Snippet } from "svelte"
import Menu, { type MenuItem } from "./canvas/Menu.svelte"
import { getEditorContext } from "./context.ts"
import { SHORTCUT_LABELS } from "./state/keys.ts"
import type { EditorPrefs } from "./state/prefs.svelte.ts"

interface Props {
  left: "inserter" | "list" | null
  ontoggle: (panel: "inserter" | "list") => void
  sidebar: boolean
  onsidebar: () => void
  title: string
  entity: string
  back: string | null
  previewUrl: string | null
  markdownHref?: string | null
  published: boolean
  canPublish: boolean
  /** Unsaved changes: "Save draft" turns from gray to the primary colour, as in the reference. */
  dirty: boolean
  prefs: EditorPrefs
  onshortcuts: () => void
  /** The selected block's toolbar when "Top toolbar" is on; it takes the document bar's place. */
  tools?: Snippet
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
  markdownHref = null,
  published,
  canPublish,
  dirty,
  prefs,
  onshortcuts,
  tools,
}: Props = $props()
const { store, t } = getEditorContext()
const main = "h-8 px-3 text-admin font-semibold"
const options = $derived<MenuItem[]>([
  {
    group: t("View"),
    label: t("Top toolbar"),
    info: t("Access all block and document tools in a single place"),
    checked: prefs.values.topToolbar,
    onselect: () => prefs.toggle("topToolbar"),
  },
  {
    label: t("Spotlight mode"),
    info: t("Focus on one block at a time"),
    checked: prefs.values.spotlight,
    onselect: () => prefs.toggle("spotlight"),
  },
  {
    label: t("Fullscreen mode"),
    info: t("Show and hide the admin user interface"),
    checked: prefs.values.fullscreen,
    onselect: () => prefs.toggle("fullscreen"),
  },
  {
    divided: true,
    group: t("Editor"),
    label: t("Visual editor"),
    checked: true,
    onselect: () => {},
  },
  // shortcut: disabled until the code editor (Faz 4.9) exists.
  { label: t("Code editor"), shortcut: "Ctrl+Shift+Alt+M", disabled: true, onselect: () => {} },
  {
    divided: true,
    group: t("Tools"),
    label: t("Keyboard shortcuts"),
    shortcut: SHORTCUT_LABELS.shortcuts,
    onselect: onshortcuts,
  },
])
const icon =
  "flex size-8 items-center justify-center rounded-xs text-wa-control hover:text-primary focus-visible:shadow-wa-focus disabled:text-wa-table-cell disabled:opacity-50 aria-pressed:bg-wa-control aria-pressed:text-white"
</script>

<div role="toolbar" aria-label={t("Editor toolbar")} class="flex h-[65px] shrink-0 items-center gap-2 border-b border-wa-nav-tab bg-card px-2 text-admin">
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
    {#if tools}
      <div class="relative flex h-12 flex-1">{@render tools()}</div>
    {:else}
      <span class="flex h-8 w-full max-w-[450px] items-center justify-center truncate rounded-sm bg-background px-3">
        {title.trim() || t("No title")} · {entity}
      </span>
    {/if}
  </div>
  {#if markdownHref}
    <a href={markdownHref} class="h-8 px-2 text-admin font-medium text-primary hover:underline focus-visible:shadow-wa-focus">{t("Markdown / MDX")}</a>
  {/if}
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
  <Menu label={t("Options")} icon={EllipsisVertical} items={options} end class="w-8" menuClass="w-[343px]" />
</div>
