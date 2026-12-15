// Dropping a left-panel item on the canvas (docs/21 §6): the block under the pointer decides the
// place, before or after it by the pointer's half, climbing out of parents that refuse the type.

import type { EditorState } from "../state/editor.svelte.ts"
import { locate, type Place } from "../state/tree.ts"
import { type Box, blockAt, boxOf, elementOf } from "./canvas-dom.ts"
import { type InserterDragData, readInserterDrag } from "./drag.ts"
import { DRAG_TYPE } from "./protocol.ts"

export interface DropTarget {
  key: string
  before: boolean
  /** Where the indicator line goes (the target block's box). */
  box: Box
}

export const isInserterDrag = (event: DragEvent) =>
  Boolean(event.dataTransfer?.types.includes(DRAG_TYPE))

export function dropTarget(event: DragEvent): DropTarget | null {
  const hit = blockAt(event.target)
  const box = boxOf(elementOf(hit?.key ?? null))
  if (!hit || !box) return null
  return { key: hit.key, before: event.clientY < box.top + box.height / 2, box }
}

/** The dragged item set by the inserter's buttons: block/component, section template or blocks. */
export function dragged(event: DragEvent): InserterDragData | null {
  return readInserterDrag(event)
}

export function dropPlace(store: EditorState, type: string, target: DropTarget | null): Place {
  let key: string | null = target?.key ?? null
  while (key) {
    const place = locate(store.blocks, key)
    if (!place) break
    if (store.accepts(place.parent, type))
      return { ...place, index: place.index + (target?.before ? 0 : 1) }
    key = place.parent
  }
  return { parent: null, index: store.blocks.length }
}
