// Which way an arrow key leaves a text block: `edge` for ProseMirror's endOfTextblock, `delta`
// in canvas order. Modified keys (selection, word jumps) stay inside the block.
export function neighbourText(
  event: Pick<KeyboardEvent, "key" | "shiftKey" | "altKey" | "ctrlKey" | "metaKey">,
  rtl: boolean,
): { edge: "up" | "down" | "backward" | "forward"; delta: -1 | 1 } | null {
  if (event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return null
  switch (event.key) {
    case "ArrowUp":
      return { edge: "up", delta: -1 }
    case "ArrowDown":
      return { edge: "down", delta: 1 }
    case "ArrowLeft":
      return rtl ? { edge: "forward", delta: 1 } : { edge: "backward", delta: -1 }
    case "ArrowRight":
      return rtl ? { edge: "backward", delta: -1 } : { edge: "forward", delta: 1 }
    default:
      return null
  }
}
