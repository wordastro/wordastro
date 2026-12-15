// Inserter drag payload shared by the left panel and the canvas iframe (docs/21 §6).
import type { BlockNode } from "@wa/blocks"
import { DRAG_TYPE } from "./protocol.ts"
import type { SectionTemplateId } from "./sections.ts"

export type InserterDragData =
  | { type: string; attrs?: Record<string, unknown> }
  | { section: SectionTemplateId }
  | { blocks: BlockNode[] }

export function startInserterDrag(event: DragEvent, data: InserterDragData): void {
  const transfer = event.dataTransfer
  if (!transfer) return
  transfer.effectAllowed = "copy"
  transfer.setData(DRAG_TYPE, JSON.stringify(data))
}

export function readInserterDrag(event: DragEvent): InserterDragData | null {
  try {
    const raw = JSON.parse(event.dataTransfer?.getData(DRAG_TYPE) ?? "") as Record<string, unknown>
    if (!raw || typeof raw !== "object") return null
    if (typeof raw.type === "string") {
      return {
        type: raw.type,
        ...(raw.attrs && typeof raw.attrs === "object"
          ? { attrs: raw.attrs as Record<string, unknown> }
          : {}),
      }
    }
    if (typeof raw.section === "string") return { section: raw.section as SectionTemplateId }
    if (Array.isArray(raw.blocks)) return { blocks: raw.blocks as BlockNode[] }
    return null
  } catch {
    return null
  }
}
