// Menu tree rules (docs/06 §6.4): one ordered list of `{ id, parentId }`, checked and reordered.

import { msg } from "../msg.ts"
import { ServiceError } from "./context.ts"

/** Deepest nesting a menu accepts; a top-level item is depth 1. */
export const MENU_MAX_DEPTH = 6

export interface MenuNodeRef {
  id: string
  parentId: string | null
}

export const MENU_MOVES = ["up", "down", "under", "out", "top"] as const
export type MenuMove = (typeof MENU_MOVES)[number]

const invalid = (message: string) =>
  new ServiceError(422, "VALIDATION_ERROR", msg("Invalid menu structure"), { items: message })

/** Throws unless `list` holds exactly `known`, parents stay inside the menu, no cycles, depth ≤ 6. */
export function checkStructure(list: MenuNodeRef[], known: ReadonlySet<string>): void {
  const ids = new Set(list.map((item) => item.id))
  if (ids.size !== list.length) throw invalid(msg("An item is listed twice."))
  if (ids.size !== known.size || [...ids].some((id) => !known.has(id))) {
    throw invalid(msg("The list must hold every item of this menu."))
  }
  const parents = new Map(list.map((item) => [item.id, item.parentId]))
  for (const item of list) {
    if (item.parentId !== null && !ids.has(item.parentId)) {
      throw invalid(msg("A parent belongs to another menu."))
    }
    let depth = 1
    for (let at = item.parentId; at !== null; at = parents.get(at) ?? null) {
      depth += 1
      if (at === item.id || depth > list.length + 1)
        throw invalid(msg("Items cannot nest in a loop."))
    }
    if (depth > MENU_MAX_DEPTH) throw invalid(`Menus nest at most ${MENU_MAX_DEPTH} levels deep.`)
  }
}

/** Depth-first order, children right after their parent, siblings in list order. */
function flatten(children: Map<string | null, string[]>, parent: string | null): MenuNodeRef[] {
  return (children.get(parent) ?? []).flatMap((id) => [
    { id, parentId: parent },
    ...flatten(children, id),
  ])
}

/** The list after one Move button (up, down, under previous, out from under parent, to the top). */
export function moveMenuItem(list: MenuNodeRef[], id: string, move: MenuMove): MenuNodeRef[] {
  const children = new Map<string | null, string[]>()
  for (const item of list)
    children.set(item.parentId, [...(children.get(item.parentId) ?? []), item.id])
  const item = list.find((row) => row.id === id)
  if (!item) return list
  const siblings = children.get(item.parentId) ?? []
  const at = siblings.indexOf(id)
  const swap = (to: number) => {
    if (to < 0 || to >= siblings.length) return
    siblings.splice(at, 1)
    siblings.splice(to, 0, id)
  }
  if (move === "up") swap(at - 1)
  else if (move === "down") swap(at + 1)
  else if (move === "top") swap(0)
  else if (move === "under" && at > 0) {
    const previous = siblings[at - 1] as string
    siblings.splice(at, 1)
    children.set(previous, [...(children.get(previous) ?? []), id])
  } else if (move === "out" && item.parentId !== null) {
    const parent = list.find((row) => row.id === item.parentId)
    const outer = children.get(parent?.parentId ?? null) ?? []
    siblings.splice(at, 1)
    outer.splice(outer.indexOf(item.parentId) + 1, 0, id)
    children.set(parent?.parentId ?? null, outer)
  }
  return flatten(children, null)
}
