// Messages between the site editor screen and its canvas iframe (same origin, docs/09 §2.4).
import type { BlockNode } from "@wa/blocks"
import type { ColorRole, PaletteColors } from "./palette.ts"
import type { SectionPlacement, SectionTemplateId } from "./sections.ts"

/** The selected block as the AI panel's context chip shows it ("Cover ×"). */
export interface CanvasSelection {
  key: string
  type: string
  title: string
  /** First part of the block's text, e.g. "Services" for a heading. */
  text?: string | null
}

export type FromCanvas =
  | {
      wa: "state"
      content: BlockNode[]
      canUndo: boolean
      canRedo: boolean
      selected: CanvasSelection | null
    }
  | { wa: "edit-image"; key: string; url: string; alt: string }

export type ToCanvas =
  | { wa: "cmd"; cmd: "undo" | "redo" | "deselect" }
  /** The inserter's keyboard path: Enter on a block adds it after the selection. */
  | { wa: "insert"; type: string; attrs?: Record<string, unknown> }
  /** Replaces the whole tree (restoring an autosaved draft). */
  | { wa: "replace-blocks"; blocks: BlockNode[] }
  /** Updates a selected block's attrs from the settings panel. */
  | { wa: "attrs"; key: string; attrs: Record<string, unknown> }
  /** Applies a palette to one block (`key`) or the whole design (`key: null`). */
  | { wa: "palette"; key: string | null; colors: PaletteColors }
  /** Applies one custom color role to one block (`key`) or the whole design (`key: null`). */
  | { wa: "color"; key: string | null; role: ColorRole; color: string }
  /** Inserts a composition section from the inserter's Patterns tab. */
  | { wa: "insert-section"; template: SectionTemplateId }
  /** Inserts a copied block tree (an unsynced pattern) after the selection or at the end. */
  | { wa: "insert-blocks"; blocks: BlockNode[] }
  /** Inserts a section before/after a top-level target or at the top/end of the design. */
  | {
      wa: "section"
      template: SectionTemplateId
      targetKey: string | null
      placement: SectionPlacement
    }

/** Drag data of an inserter item (`{ type, attrs }` JSON), dropped on the canvas iframe. */
export const DRAG_TYPE = "application/x-wa-block"

export const send = (target: Window | null, message: FromCanvas | ToCanvas) =>
  target?.postMessage(message, location.origin)

/** Our own messages only: same origin and a `wa` tag. */
export function received<T extends FromCanvas | ToCanvas>(event: MessageEvent): T | null {
  if (event.origin !== location.origin) return null
  const data = event.data as T | null
  return data && typeof data === "object" && "wa" in data ? data : null
}

/** The header's device preview widths. */
export type Device = "desktop" | "tablet" | "mobile"

/** Blocks the canvas edits in place; the rest change through toolbars or the AI panel. */
export const TEXT_BLOCKS = new Set(["core/paragraph", "core/heading", "core/list-item"])
