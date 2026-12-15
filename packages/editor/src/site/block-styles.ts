// In-editor Copy styles / Paste styles clipboard for the block context menu.
import type { BlockNode } from "@wa/blocks"
import type { EditorState } from "../state/editor.svelte.ts"

interface CopiedStyles {
  style?: BlockNode["style"]
  className?: string
}

let copied: CopiedStyles | null = null

export function copyBlockStyles(node: BlockNode): void {
  copied = {
    ...(node.style ? { style: JSON.parse(JSON.stringify(node.style)) as BlockNode["style"] } : {}),
    ...(node.className !== undefined ? { className: node.className } : {}),
  }
}

export function hasCopiedStyles(): boolean {
  return Boolean(copied && (copied.style || copied.className !== undefined))
}

export function applyCopiedStyles(store: EditorState, key: string): void {
  if (!copied) return
  const styles = copied
  store.update(
    key,
    (node) => {
      const next: BlockNode = { ...node }
      if (styles.style) next.style = JSON.parse(JSON.stringify(styles.style)) as BlockNode["style"]
      else delete next.style
      if (styles.className !== undefined) next.className = styles.className
      else delete next.className
      return next
    },
    `styles:${key}`,
  )
}
