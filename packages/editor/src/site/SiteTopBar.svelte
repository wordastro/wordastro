<script lang="ts">
// Site editor header (docs/09 AIB6): logo, the left panel's "+", history | the "Homepage ⌘K"
// document bar | view site, device preview, fullscreen, help, AI panel, (settings, styles), Save,
// Publish, options. No list view: sections change through the canvas toolbar and the AI panel.

import type { WaI18n } from "@wa/i18n"
import {
  CircleQuestionMark,
  Contrast,
  EllipsisVertical,
  ExternalLink,
  Laptop,
  LayoutTemplate,
  Maximize2,
  PanelRight,
  Plus,
  Redo2,
  Sparkles,
  Undo2,
  X,
} from "@wa/icons/svelte"
import Button from "@wa/ui/svelte/Button"
import Menu, { type MenuItem } from "../canvas/Menu.svelte"
import type { Device } from "./protocol.ts"

interface Props {
  t: WaI18n["t"]
  canUndo: boolean
  canRedo: boolean
  /** Unsaved changes: Save is disabled while the design matches the stored one. */
  dirty: boolean
  /** Autosave status text next to the Save button. */
  draftStatus?: string | null
  canLaunch: boolean
  ai: boolean
  /** The right block settings panel is open. */
  settings: boolean
  /** The left panel (inserter) is open. */
  inserter: boolean
  device: Device
  onai: () => void
  onsettings: () => void
  oninserter: () => void
  onhistory: (step: "undo" | "redo") => void
  oncommand: () => void
  onhelp: () => void
  onrevisions: () => void
  ondevice: (device: Device) => void
  onfullscreen: () => void
}

let {
  t,
  canUndo,
  canRedo,
  dirty,
  draftStatus = null,
  canLaunch,
  ai,
  settings,
  inserter,
  device,
  onai,
  onsettings,
  oninserter,
  onhistory,
  oncommand,
  onhelp,
  onrevisions,
  ondevice,
  onfullscreen,
}: Props = $props()
const devices = $derived<MenuItem[]>(
  (
    [
      ["desktop", t("Desktop")],
      ["tablet", t("Tablet")],
      ["mobile", t("Mobile")],
    ] as const
  ).map(([value, label]) => ({
    label,
    checked: device === value,
    onselect: () => ondevice(value),
  })),
)
const options = $derived<MenuItem[]>([
  { label: t("Command palette"), shortcut: "Ctrl+K", onselect: oncommand },
  { label: t("Revision history"), onselect: onrevisions },
  { label: t("Keyboard shortcuts"), onselect: onhelp },
  { label: t("View site"), divided: true, onselect: () => window.open("/", "_blank", "noopener") },
])
const icon =
  "flex size-9 items-center justify-center rounded-xs text-wa-control hover:text-primary focus-visible:shadow-wa-focus disabled:text-wa-table-cell disabled:opacity-50 aria-pressed:bg-wa-control aria-pressed:text-white"
</script>

<div role="toolbar" aria-label={t("Editor toolbar")} class="flex h-[68px] shrink-0 items-center gap-1.5 bg-card pe-3 text-admin">
  <a href="/wa-admin" aria-label={t("Back to the dashboard")} class="flex size-[68px] shrink-0 items-center justify-center bg-wa-control focus-visible:shadow-wa-focus">
    <img src="/favicon.svg" alt="" class="size-9" />
  </a>
  <button
    type="button"
    aria-label={t("Block inserter")}
    aria-pressed={inserter}
    data-inserter-trigger
    class="ms-3 flex size-9 items-center justify-center rounded-xs bg-primary text-primary-foreground focus-visible:shadow-wa-focus aria-pressed:bg-wa-control"
    onclick={oninserter}
  >
    {#if inserter}<X size={24} strokeWidth={1.5} />{:else}<Plus size={24} strokeWidth={1.5} />{/if}
  </button>
  <button type="button" aria-label={t("Undo")} class="{icon} ms-1.5" disabled={!canUndo} onclick={() => onhistory("undo")}><Undo2 size={24} strokeWidth={1.5} /></button>
  <button type="button" aria-label={t("Redo")} class={icon} disabled={!canRedo} onclick={() => onhistory("redo")}><Redo2 size={24} strokeWidth={1.5} /></button>
  <div class="flex flex-1 justify-center">
    <button type="button" class="flex h-9 w-full max-w-[270px] items-center gap-3 rounded-sm bg-background px-3 hover:text-primary focus-visible:shadow-wa-focus" onclick={oncommand}>
      <LayoutTemplate size={20} strokeWidth={1.5} class="text-wa-table-cell" />
      <span class="flex-1 truncate text-center">{t("Homepage")}</span>
      <kbd class="font-sans text-wa-table-cell">⌘K</kbd>
    </button>
  </div>
  <a href="/" target="_blank" rel="noopener" aria-label={t("View site")} class={icon}><ExternalLink size={22} strokeWidth={1.5} /></a>
  <Menu label={t("Preview")} icon={Laptop} items={devices} end class="w-9" />
  <button type="button" aria-label={t("Fullscreen")} class={icon} onclick={onfullscreen}><Maximize2 size={20} strokeWidth={1.5} /></button>
  <button type="button" aria-label={t("Help")} class={icon} onclick={onhelp}><CircleQuestionMark size={22} strokeWidth={1.5} /></button>
  <button type="button" aria-label={t("AI assistant")} aria-pressed={ai} class={icon} onclick={onai}><Sparkles size={22} strokeWidth={1.5} /></button>
  <button type="button" aria-label={t("Settings")} aria-pressed={settings} class={icon} onclick={onsettings}><PanelRight size={22} strokeWidth={1.5} /></button>
  <button type="button" aria-label={t("Styles")} title={t("Not configured")} class={icon} disabled><Contrast size={22} strokeWidth={1.5} /></button>
  {#if draftStatus}
    <span role="status" data-draft-status class="me-1 max-w-48 truncate text-admin-xs text-wa-table-cell">{draftStatus}</span>
  {/if}
  <Button type="submit" name="do" value="save" variant="outline" disabled={!dirty} class="h-9 rounded-xs">{t("Save")}</Button>
  <Button type="submit" name="do" value={canLaunch ? "publish" : "save"} class="h-9 rounded-xs">{t("Publish")}</Button>
  <Menu label={t("Options")} icon={EllipsisVertical} items={options} end class="w-9" menuClass="w-64" />
</div>
