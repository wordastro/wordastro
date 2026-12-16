import { atom } from "nanostores"

/** Select-all signal shared by the list table header checkbox and its row checkboxes. */
export interface ListSelectionSignal {
  table: string
  checked: boolean
  seq: number
}

export const listSelection = atom<ListSelectionSignal | null>(null)

let seq = 0

export function selectAllRows(table: string, checked: boolean): void {
  seq += 1
  listSelection.set({ table, checked, seq })
}
