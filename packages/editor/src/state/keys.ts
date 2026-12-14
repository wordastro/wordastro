// Editor keyboard shortcuts as in the reference editor's block menu (docs/07 §4.4).
export type Shortcut =
  | "undo"
  | "redo"
  | "duplicate"
  | "remove"
  | "insertBefore"
  | "insertAfter"
  | "shortcuts"

type Keys = Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey">

/** Maps a keydown to an editor command; `code` keeps Alt combinations layout independent. */
export function shortcutOf(event: Keys): Shortcut | null {
  const primary = event.ctrlKey || event.metaKey
  const { shiftKey: shift, altKey: alt, code } = event
  if (primary && !alt && code === "KeyZ") return shift ? "redo" : "undo"
  if (primary && !alt && !shift && code === "KeyY") return "redo"
  if (primary && shift && !alt && code === "KeyD") return "duplicate"
  if (!primary && shift && alt && code === "KeyZ") return "remove"
  if (!primary && shift && alt && code === "KeyH") return "shortcuts"
  if (primary && alt && !shift && code === "KeyT") return "insertBefore"
  if (primary && alt && !shift && code === "KeyY") return "insertAfter"
  return null
}

/** The label shown next to a menu item (non-Mac spelling, as the reference shows it). */
export const SHORTCUT_LABELS: Partial<Record<Shortcut, string>> = {
  duplicate: "Ctrl+Shift+D",
  insertBefore: "Ctrl+Alt+T",
  insertAfter: "Ctrl+Alt+Y",
  remove: "Shift+Alt+Z",
  undo: "Ctrl+Z",
  redo: "Ctrl+Shift+Z",
  shortcuts: "Shift+Alt+H",
}
