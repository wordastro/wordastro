// Line diff for revision compare (docs/07 §4.8): a longest-common-subsequence table, capped so
// very large snapshots fall back to a plain remove/add block instead of exhausting memory.

export type DiffKind = "same" | "add" | "remove"

export interface DiffLine {
  kind: DiffKind
  text: string
}

const MAX_CELLS = 1_000_000

/** Compares two texts line by line; `add` lines exist only in `after`. */
export function diffLines(before: string, after: string): DiffLine[] {
  const a = before.replace(/\r\n?/g, "\n").split("\n")
  const b = after.replace(/\r\n?/g, "\n").split("\n")
  if (a.length * b.length > MAX_CELLS) {
    return [
      ...a.map((text) => ({ kind: "remove" as const, text })),
      ...b.map((text) => ({ kind: "add" as const, text })),
    ]
  }
  const table: Uint32Array[] = Array.from(
    { length: a.length + 1 },
    () => new Uint32Array(b.length + 1),
  )
  for (let i = a.length - 1; i >= 0; i -= 1) {
    const row = table[i] as Uint32Array
    const next = table[i + 1] as Uint32Array
    for (let j = b.length - 1; j >= 0; j -= 1) {
      row[j] =
        a[i] === b[j]
          ? (next[j + 1] as number) + 1
          : Math.max(next[j] as number, row[j + 1] as number)
    }
  }
  const out: DiffLine[] = []
  let i = 0
  let j = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push({ kind: "same", text: a[i] as string })
      i += 1
      j += 1
    } else if (((table[i + 1] as Uint32Array)[j] ?? 0) >= ((table[i] as Uint32Array)[j + 1] ?? 0)) {
      out.push({ kind: "remove", text: a[i] as string })
      i += 1
    } else {
      out.push({ kind: "add", text: b[j] as string })
      j += 1
    }
  }
  while (i < a.length) {
    out.push({ kind: "remove", text: a[i] as string })
    i += 1
  }
  while (j < b.length) {
    out.push({ kind: "add", text: b[j] as string })
    j += 1
  }
  return out
}

export function diffCounts(lines: DiffLine[]): { added: number; removed: number } {
  return {
    added: lines.filter((line) => line.kind === "add").length,
    removed: lines.filter((line) => line.kind === "remove").length,
  }
}
