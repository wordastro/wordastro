// Shared behaviour of rich text blocks: typing groups, Enter adds a block, Backspace removes it,
// and in paragraphs "/" opens the slash menu (arrow keys, Enter and Escape drive it).
import type { RichText } from "@wa/blocks"
import type { EditorContext } from "../context.ts"
import { searchBlocks } from "../panels/search.ts"

export const ALIGN: Record<string, string> = {
  start: "text-start",
  center: "text-center",
  end: "text-end",
}

/** Blocks the slash menu offers for `key`: the ones its parent accepts, matching the query. */
export const slashMatches = ({ store, t, slash }: EditorContext, key: string) =>
  searchBlocks(store.registry, t, slash.query, (type) => store.accepts(store.parentOf(key), type))

export function textHandlers(context: EditorContext, key: string, next: string) {
  const { store, slash } = context
  return {
    onchange: (text: RichText) => store.setAttrs(key, { text }, `text:${key}`),
    onenter: () => {
      store.insert(next, store.placeFor(next, key))
    },
    onbackspaceempty: () => {
      store.remove(key)
      store.focusKey = store.selected
    },
    ontext: (text: string) => slash.follow(key, text),
    onkey: (event: KeyboardEvent) => {
      if (slash.key !== key) return false
      const found = slashMatches(context, key)
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        slash.move(event.key === "ArrowDown" ? 1 : -1, found.length)
        return true
      }
      if (event.key === "Escape") {
        slash.close()
        return true
      }
      const chosen = found[slash.index]
      if (event.key !== "Enter" || !chosen) return false
      slash.close()
      store.replaceWith(key, chosen.name)
      return true
    },
  }
}
