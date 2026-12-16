// Keyboard shortcuts of the widgets editor (docs/18 §3): the same keys as the block editor,
// applied to the active area's EditorState.
import type { EditorState } from "@wa/editor/state/editor.svelte.ts"
import { shortcutOf } from "@wa/editor/state/keys.ts"

export interface KeyActions {
  undo: () => void
  redo: () => void
  shortcuts: () => void
  typing: () => void
}

export function handleWidgetKey(event: KeyboardEvent, store: EditorState, actions: KeyActions) {
  const shortcut = shortcutOf(event)
  const key = store.selected
  if (!shortcut) {
    if (event.key === "Escape" && !event.defaultPrevented && key) {
      event.preventDefault()
      ;(document.activeElement as HTMLElement | null)?.blur()
      store.select(store.parentOf(key))
    } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey) actions.typing()
    return
  }
  if (shortcut === "shortcuts") {
    event.preventDefault()
    actions.shortcuts()
    return
  }
  const formField =
    event.target instanceof HTMLElement && event.target.matches("input, textarea, select")
  if ((shortcut === "undo" || shortcut === "redo") && formField) return
  if (shortcut !== "undo" && shortcut !== "redo" && !key) return
  event.preventDefault()
  if (shortcut === "undo") actions.undo()
  else if (shortcut === "redo") actions.redo()
  else if (!key) return
  else if (shortcut === "duplicate") store.duplicate(key)
  else if (shortcut === "remove") store.remove(key)
  else {
    const node = store.insertBeside(key, shortcut === "insertBefore" ? 0 : 1)
    if (node) store.focusKey = node._key
  }
}
