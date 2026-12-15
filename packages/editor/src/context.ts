// Shared editor context for the island's components (store, translations, the focused rich text).
import type { Editor } from "@tiptap/core"
import type { BlockNode } from "@wa/blocks"
import type { WaI18n } from "@wa/i18n"
import { getContext, setContext } from "svelte"
import type { Slash } from "./canvas/slash.svelte.ts"
import type { EditorState } from "./state/editor.svelte.ts"
import type { EditorPrefs } from "./state/prefs.svelte.ts"
import type { Place } from "./state/tree.ts"

/** A component catalog item for the left panel (docs/21 §6); A is composition, T template, D deployed. */
export interface ComponentCatalogItem {
  name: string
  label: string
  description?: string | null
  /** Folder or namespace group for the Components tab. */
  group?: string
  version: number
  hash: string
  props: {
    name: string
    type: string
    required: boolean
    default?: unknown
    options?: string[]
    label?: string
    overridable?: boolean
  }[]
  slots: string[]
  source: "template" | "compiled"
  hasSource?: boolean
  overriddenBy?: string | null
}

/** A stored section pattern (docs/21 §5) offered by the Patterns tab. */
export interface PatternCatalogItem {
  id: string
  slug: string
  title: string
  description?: string | null
  synced: boolean
  content: BlockNode[]
}

/** A library image the inserter's Media tab offers. */
export interface LibraryImage {
  id: string
  url: string
  alt: string
  title: string
  width?: number | null
  height?: number | null
}

export interface EditorContext {
  store: EditorState
  t: WaI18n["t"]
  /** Block keys → validation messages from the last save (422 paths). */
  issues: Map<string, string[]>
  /** The TipTap editor that last had focus, for the toolbar's format buttons. */
  rich: { current: Editor | null; key: string | null; version: number }
  /**
   * Opens the inserter; the chosen block replaces a block key (an empty paragraph) or goes to a
   * place (a "+" between blocks); without a target it lands after the selection.
   */
  openInserter: (target?: string | Place | null) => void
  /** Recent library images (Media tab). */
  images: LibraryImage[]
  /** View preferences from the header's Options menu. */
  prefs: EditorPrefs
  /** Template/deployed components offered by the site editor's Components tab. */
  components?: ComponentCatalogItem[]
  /** Stored section patterns offered by the Patterns tab. */
  patterns?: PatternCatalogItem[]
  /** Admin locale for AI requests from the editor panel. */
  locale?: string
  /** The inline block menu a "/" in an empty paragraph opens. */
  slash: Slash
}

const KEY = Symbol("wa-editor")

export const setEditorContext = (context: EditorContext) => setContext(KEY, context)
export const getEditorContext = () => getContext<EditorContext>(KEY)

// Copies of the Bejamas Input / NativeSelect classes: @wa/ui has no Svelte counterparts for them yet.
// shortcut: replace with packages/ui/src/svelte/{input,native-select} once those counterparts exist.
export const FIELD =
  "h-8 w-full min-w-0 rounded-md border border-input bg-card px-2 text-admin text-wa-control outline-none placeholder:text-muted-foreground focus-visible:border-primary focus-visible:shadow-wa-focus"
export const SELECT = `${FIELD} pe-6`
export const LABEL = "flex flex-col gap-1 text-admin"
