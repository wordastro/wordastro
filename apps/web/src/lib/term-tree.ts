import type { Term } from "@wa/db"

/** Terms in tree order (parents before children) with their depth; orphans count as roots. */
export function termTree(terms: Term[]): { term: Term; depth: number }[] {
  const ids = new Set(terms.map((term) => term.id))
  const children = new Map<string, Term[]>()
  for (const term of terms) {
    const parent = term.parentId && ids.has(term.parentId) ? term.parentId : ""
    children.set(parent, [...(children.get(parent) ?? []), term])
  }
  const out: { term: Term; depth: number }[] = []
  const seen = new Set<string>()
  const walk = (parent: string, depth: number) => {
    for (const term of children.get(parent) ?? []) {
      if (seen.has(term.id)) continue
      seen.add(term.id)
      out.push({ term, depth })
      walk(term.id, depth + 1)
    }
  }
  walk("", 0)
  return out
}

/** "— " per level, as in parent selects and the terms list. */
export const indent = (depth: number) => "— ".repeat(depth)
