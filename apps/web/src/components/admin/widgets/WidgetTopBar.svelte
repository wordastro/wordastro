<script lang="ts">
// Widgets top bar (docs/18 §3.1): title, inserter, history and list view on the start side;
// settings toggle, Update and Options on the end side.

import Menu, { type MenuItem } from "@wa/editor/canvas/Menu.svelte"
import { getEditorContext } from "@wa/editor/context.ts"
import { SHORTCUT_LABELS } from "@wa/editor/state/keys.ts"
import type { EditorPrefs } from "@wa/editor/state/prefs.svelte.ts"
import {
  EllipsisVertical,
  PanelRight,
  Plus,
  Redo2,
  TextAlignStart,
  Undo2,
  X,
} from "@wa/icons/svelte"

interface Props {
  left: "inserter" | "list" | null
  onleft: (panel: "inserter" | "list") => void
  sidebar: boolean
  onsidebar: () => void
  dirty: boolean
  saving: boolean
  canUndo: boolean
  canRedo: boolean
  onundo: () => void
  onredo: () => void
  onsave: () => void
  prefs: EditorPrefs
  onshortcuts: () => void
}

let {
  left,
  onleft,
  sidebar,
  onsidebar,
  dirty,
  saving,
  canUndo,
  canRedo,
  onundo,
  onredo,
  onsave,
  prefs,
  onshortcuts,
}: Props = $props()
const { t } = getEditorContext()
const icon =
  "flex size-8 items-center justify-center rounded-xs text-wa-control hover:text-primary focus-visible:shadow-wa-focus disabled:text-wa-disabled aria-pressed:bg-wa-control aria-pressed:text-white"
const options = $derived<MenuItem[]>([
  {
    group: t("View"),
    label: t("Fullscreen mode"),
    info: t("Show and hide the admin user interface"),
    checked: prefs.values.fullscreen,
    onselect: () => prefs.toggle("fullscreen"),
  },
  {
    divided: true,
    group: t("Tools"),
    label: t("Keyboard shortcuts"),
    shortcut: SHORTCUT_LABELS.shortcuts,
    onselect: onshortcuts,
  },
])
</script>

<header
  role="region"
  aria-label={t("Widgets top bar")}
  class="flex h-16 shrink-0 items-center gap-2 border-b border-wa-nav-tab bg-card pe-2 ps-4 text-admin"
>
  <span class="me-3 text-admin-title leading-none font-normal text-wa-heading">{t("Widgets")}</span>
  <button
    type="button"
    aria-label={t("Block inserter")}
    aria-pressed={left === "inserter"}
    class="flex size-8 items-center justify-center rounded-xs bg-primary text-primary-foreground focus-visible:shadow-wa-focus aria-pressed:bg-wa-control"
    onclick={() => onleft("inserter")}
  >
    {#if left === "inserter"}<X size={24} strokeWidth={1.5} />{:else}<Plus size={24} strokeWidth={1.5} />{/if}
  </button>
  <button type="button" aria-label={t("Undo")} class={icon} disabled={!canUndo} onclick={onundo}>
    <Undo2 size={24} strokeWidth={1.5} />
  </button>
  <button type="button" aria-label={t("Redo")} class={icon} disabled={!canRedo} onclick={onredo}>
    <Redo2 size={24} strokeWidth={1.5} />
  </button>
  <button
    type="button"
    aria-label={t("Document overview")}
    aria-pressed={left === "list"}
    class={icon}
    onclick={() => onleft("list")}
  >
    <TextAlignStart size={24} strokeWidth={1.5} />
  </button>
  <span class="flex-1"></span>
  <button
    type="button"
    aria-label={t("Settings")}
    aria-pressed={sidebar}
    class={icon}
    onclick={onsidebar}
  >
    <PanelRight size={24} strokeWidth={1.5} />
  </button>
  <button
    type="button"
    disabled={!dirty || saving}
    class="h-8 rounded-xs bg-primary px-3 text-admin font-medium text-primary-foreground hover:bg-wa-primary-hover focus-visible:shadow-wa-focus-primary disabled:opacity-40"
    onclick={onsave}
  >
    {saving ? t("Updating…") : t("Update")}
  </button>
  <Menu
    label={t("Options")}
    icon={EllipsisVertical}
    items={options}
    end
    class="h-8 w-8"
    menuClass="w-[280px]"
  />
</header>
