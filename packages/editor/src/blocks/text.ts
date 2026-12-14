// Shared behaviour of rich text blocks: typing groups, Enter adds a block, Backspace removes it.
import type { RichText } from "@wa/blocks"
import type { EditorContext } from "../context.ts"

export const ALIGN: Record<string, string> = {
  start: "text-start",
  center: "text-center",
  end: "text-end",
}

export function textHandlers({ store, openInserter }: EditorContext, key: string, next: string) {
  return {
    onchange: (text: RichText) => store.setAttrs(key, { text }, `text:${key}`),
    onenter: () => {
      store.insert(next, store.placeFor(next, key))
    },
    onbackspaceempty: () => {
      store.remove(key)
      store.focusKey = store.selected
    },
    onslash: () => openInserter(key),
  }
}
