// State of the Appearance → Widgets editor (docs/18 §3): one EditorState per widget area, shared
// selection, inserter target, save status and keyboard commands. Kept in a runes module so the
// island component stays a thin view.
import { createCoreRegistry } from "@wa/blocks"
import type { Place } from "@wa/editor"
import { Slash } from "@wa/editor/canvas/slash.svelte.ts"
import { type EditorContext, setEditorContext } from "@wa/editor/context.ts"
import { EditorState } from "@wa/editor/state/editor.svelte.ts"
import { loadBlocks } from "@wa/editor/state/load.ts"
import { EditorPrefs } from "@wa/editor/state/prefs.svelte.ts"
import type { WaI18n } from "@wa/i18n"
import { handleWidgetKey } from "./keyboard.ts"
import { fetchWidgetRevisions, saveWidgetAreas } from "./save.ts"
import type { WidgetAreaData } from "./types"

export interface AreaModel extends WidgetAreaData {
  store: EditorState
  initial: string
}
export interface Notice {
  kind: "success" | "error" | "conflict"
  message: string
}
type Target = { area: string; place: Place | null; replace: string | null }

export class WidgetsState {
  areas = $state.raw<AreaModel[]>([])
  expanded = $state<Record<string, boolean>>({})
  selectedArea = $state<string | null>(null)
  tab = $state<"areas" | "block">("areas")
  left = $state<"inserter" | "list" | null>(null)
  sidebar = $state(true)
  shortcuts = $state(false)
  preview = $state(false)
  saving = $state(false)
  typing = $state(false)
  notice = $state<Notice | null>(null)
  target = $state<Target | null>(null)
  rich = $state<EditorContext["rich"]>({ current: null, key: null, version: 0 })
  slash = new Slash()
  prefs = new EditorPrefs()
  issues = new Map<string, string[]>()
  readonly registry = createCoreRegistry()
  readonly fallback = new EditorState(this.registry)
  readonly t: WaI18n["t"]
  activeArea = $derived(this.areas.find((area) => area.name === this.selectedArea) ?? null)
  activeStore = $derived(this.activeArea?.store ?? this.fallback)
  selectedNode = $derived(this.activeStore.get(this.activeStore.selected))
  dirty = $derived(this.areas.some((area) => JSON.stringify(area.store.blocks) !== area.initial))
  canUndo = $derived(this.areas.some((area) => area.store.canUndo))
  canRedo = $derived(this.areas.some((area) => area.store.canRedo))
  constructor(initialAreas: WidgetAreaData[], t: WaI18n["t"]) {
    this.t = t
    const keys = new Set<string>()
    this.areas = initialAreas.map((area) => {
      const store = new EditorState(this.registry, loadBlocks(area.widgets, keys))
      return { ...area, store, initial: JSON.stringify(store.blocks) }
    })
    this.expanded = Object.fromEntries(initialAreas.map((area, index) => [area.name, index === 0]))
    this.selectedArea = initialAreas[0]?.name ?? null
  }
  openInserterFor(name: string | null, at: string | Place | null = null) {
    const areaName = name ?? this.selectedArea ?? this.areas[0]?.name ?? null
    const area = this.areas.find((item) => item.name === areaName)
    if (!area) return
    this.expanded = { ...this.expanded, [area.name]: true }
    if (typeof at === "string") this.target = { area: area.name, replace: at, place: null }
    else if (at) this.target = { area: area.name, place: at, replace: null }
    else {
      this.target = {
        area: area.name,
        place: { parent: null, index: area.store.blocks.length },
        replace: null,
      }
    }
    this.left = "inserter"
  }
  pick(type: string, attrs?: Record<string, unknown>) {
    const name = this.target?.area ?? this.selectedArea ?? this.areas[0]?.name
    const store = this.areas.find((area) => area.name === name)?.store
    if (!store) return
    if (this.target?.replace && store.get(this.target.replace)) {
      store.replaceWith(this.target.replace, type, attrs)
    } else {
      store.insert(type, this.target?.place ?? { parent: null, index: store.blocks.length }, attrs)
    }
    this.target = null
    this.left = null
  }
  selectArea(name: string) {
    if (this.selectedArea === name) return
    for (const area of this.areas) {
      if (area.name !== name && area.store.selected) area.store.selected = null
    }
    this.selectedArea = name
  }
  selectBlock(name: string, key: string) {
    if (this.selectedArea !== name) this.selectArea(name)
    if (key) this.tab = "block"
  }
  header(name: string) {
    this.selectArea(name)
    for (const area of this.areas) if (area.store.selected) area.store.selected = null
    this.tab = "areas"
    this.expanded = { ...this.expanded, [name]: !this.expanded[name] }
  }
  toggleLeft(panel: "inserter" | "list") {
    if (this.left === panel) {
      this.left = null
      return
    }
    if (panel === "inserter") this.target = null
    this.left = panel
  }
  undo() {
    const store = this.activeStore.canUndo
      ? this.activeStore
      : this.areas.find((area) => area.store.canUndo)?.store
    store?.undo()
  }
  redo() {
    const store = this.activeStore.canRedo
      ? this.activeStore
      : this.areas.find((area) => area.store.canRedo)?.store
    store?.redo()
  }
  onkeydown(event: KeyboardEvent) {
    handleWidgetKey(event, this.activeStore, {
      undo: () => this.undo(),
      redo: () => this.redo(),
      shortcuts: () => (this.shortcuts = true),
      typing: () => (this.typing = true),
    })
  }
  applyServer(rows: { name: string; revision: number }[]) {
    const byName = new Map(rows.map((row) => [row.name, row]))
    this.areas = this.areas.map((area) => {
      const row = byName.get(area.name)
      if (!row) return area
      return { ...area, revision: row.revision, initial: JSON.stringify(area.store.blocks) }
    })
  }
  async save() {
    if (this.saving || !this.dirty) return
    this.saving = true
    this.notice = null
    const outcome = await saveWidgetAreas(
      this.areas.map((area) => ({
        name: area.name,
        revision: area.revision,
        blocks: area.store.blocks,
      })),
    )
    if (outcome.kind === "success") {
      this.applyServer(outcome.rows)
      this.notice = { kind: "success", message: this.t("Widgets saved.") }
    } else {
      const fallback =
        outcome.kind === "conflict"
          ? this.t("Widgets were changed elsewhere.")
          : this.t("Could not save widgets.")
      this.notice = { kind: outcome.kind, message: outcome.message ?? fallback }
    }
    this.saving = false
  }
  async overwrite() {
    const revisions = await fetchWidgetRevisions()
    this.areas = this.areas.map((area) => ({
      ...area,
      revision: revisions.get(area.name) ?? area.revision,
    }))
    this.notice = null
    await this.save()
  }
}
export function setWidgetsContext(state: WidgetsState) {
  const context: EditorContext = {
    get store() {
      return state.activeStore
    },
    t: state.t,
    issues: state.issues,
    rich: state.rich,
    openInserter: (at) => state.openInserterFor(state.selectedArea, at ?? null),
    images: [],
    prefs: state.prefs,
    slash: state.slash,
  }
  setEditorContext(context)
}
