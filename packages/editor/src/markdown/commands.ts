// Toolbar commands for the Markdown entry editor: pure transforms over the textarea value and
// selection, so the island only has to write the result back and restore the selection.
export interface EditState {
  value: string
  selectionStart: number
  selectionEnd: number
}

export interface EditResult {
  value: string
  selectionStart: number
  selectionEnd: number
}

const clampState = (state: EditState): EditState => {
  const length = state.value.length
  const start = Math.max(0, Math.min(length, state.selectionStart))
  const end = Math.max(start, Math.min(length, state.selectionEnd))
  return { value: state.value, selectionStart: start, selectionEnd: end }
}

/** Wraps the selection with `marker`; running it again on a wrapped selection removes the markers. */
export function wrapSelection(state: EditState, marker: string): EditResult {
  const { value, selectionStart: start, selectionEnd: end } = clampState(state)
  const selected = value.slice(start, end)
  const before = value.slice(Math.max(0, start - marker.length), start)
  const after = value.slice(end, end + marker.length)
  if (selected && before === marker && after === marker) {
    return {
      value: value.slice(0, start - marker.length) + selected + value.slice(end + marker.length),
      selectionStart: start - marker.length,
      selectionEnd: end - marker.length,
    }
  }
  if (
    selected.length >= marker.length * 2 &&
    selected.startsWith(marker) &&
    selected.endsWith(marker)
  ) {
    const inner = selected.slice(marker.length, selected.length - marker.length)
    return {
      value: value.slice(0, start) + inner + value.slice(end),
      selectionStart: start,
      selectionEnd: start + inner.length,
    }
  }
  const innerStart = start + marker.length
  return {
    value: value.slice(0, start) + marker + selected + marker + value.slice(end),
    selectionStart: innerStart,
    selectionEnd: innerStart + selected.length,
  }
}

/** Inserts `[label](url)`: the label is the selection (or "link") and the URL is selected for typing. */
export function insertLink(state: EditState, url = "https://"): EditResult {
  const { value, selectionStart: start, selectionEnd: end } = clampState(state)
  const label = value.slice(start, end) || "link"
  const inserted = `[${label}](${url})`
  const urlStart = start + 1 + label.length + 2
  return {
    value: value.slice(0, start) + inserted + value.slice(end),
    selectionStart: urlStart,
    selectionEnd: urlStart + url.length,
  }
}

/** Inserts `![alt](url)` at the selection and puts the caret after it. */
export function insertImage(state: EditState, alt: string, url: string): EditResult {
  const { value, selectionStart: start, selectionEnd: end } = clampState(state)
  const inserted = `![${alt}](${url})`
  const caret = start + inserted.length
  return {
    value: value.slice(0, start) + inserted + value.slice(end),
    selectionStart: caret,
    selectionEnd: caret,
  }
}

export type LineKind = "heading" | "bullet" | "numbered" | "quote"

const LINE_MATCH: Record<LineKind, RegExp> = {
  heading: /^#{1,6} /,
  bullet: /^[-*+] /,
  numbered: /^\d+[.)] /,
  quote: /^> /,
}

const linePrefix = (kind: LineKind, index: number) => {
  if (kind === "heading") return "## "
  if (kind === "bullet") return "- "
  if (kind === "numbered") return `${index + 1}. `
  return "> "
}

/** Toggles a block prefix on every line the selection touches; ordered lists renumber from 1. */
export function toggleLines(state: EditState, kind: LineKind): EditResult {
  const { value, selectionStart: start, selectionEnd: end } = clampState(state)
  const lineStart = value.lastIndexOf("\n", start - 1) + 1
  const probe = end > start && value[end - 1] === "\n" ? end - 1 : end
  const nextBreak = value.indexOf("\n", probe)
  const lineEnd = nextBreak === -1 ? value.length : nextBreak
  const block = value.slice(lineStart, lineEnd)
  const lines = block.split("\n")
  const match = LINE_MATCH[kind]
  const removeAll = lines.every((line) => match.test(line))
  const lengths = lines.map((line) => line.match(match)?.[0].length ?? 0)
  const out: string[] = []
  const mapped: {
    newStart: number
    oldStart: number
    oldEnd: number
    oldPrefix: number
    newPrefix: number
  }[] = []
  let oldOffset = 0
  let newOffset = 0
  lines.forEach((line, index) => {
    const oldPrefix = lengths[index] ?? 0
    const body = removeAll ? line.slice(oldPrefix) : line.replace(match, "")
    const prefix = removeAll ? "" : linePrefix(kind, index)
    const next = prefix + body
    mapped.push({
      oldStart: lineStart + oldOffset,
      oldEnd: lineStart + oldOffset + line.length,
      oldPrefix,
      newPrefix: prefix.length,
      newStart: lineStart + newOffset,
    })
    out.push(next)
    oldOffset += line.length + 1
    newOffset += next.length + 1
  })
  const mapPosition = (position: number) => {
    for (const entry of mapped) {
      if (position > entry.oldEnd) continue
      const contentStart = entry.oldStart + entry.oldPrefix
      if (position <= contentStart) return entry.newStart + entry.newPrefix
      return entry.newStart + entry.newPrefix + (position - contentStart)
    }
    const last = mapped.at(-1)
    if (!last) return position
    return last.newStart + last.newPrefix + (position - (last.oldStart + last.oldPrefix))
  }
  const leading = value.slice(0, lineStart)
  const trailing = value.slice(lineEnd)
  const newBlock = out.join("\n")
  const nextValue = leading + newBlock + trailing
  return {
    value: nextValue,
    selectionStart: mapPosition(start),
    selectionEnd: end === start ? mapPosition(start) : mapPosition(end),
  }
}
