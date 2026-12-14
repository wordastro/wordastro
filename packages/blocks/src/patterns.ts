// Synced section resolution (docs/21 §5): `core/ref` stores a pattern id and optional per-page
// overrides; the host app injects a resolver that loads the pattern's block tree from the DB.
import type { BlockNode } from "./document.ts"

export type PatternResolver = (id: string) => Promise<BlockNode[] | null>

export type BlockOverrides = Record<string, Record<string, unknown>>

let resolver: PatternResolver | null = null

export function configurePatterns(next: PatternResolver | null): void {
  resolver = next
}

export async function resolvePattern(id: string): Promise<BlockNode[] | null> {
  if (!resolver) return null
  try {
    return await resolver(id)
  } catch (error) {
    console.error(`Synced section "${id}" failed to resolve`, error)
    return null
  }
}

/** Applies `overrides[blockKey][prop]` to matching nodes in a pattern tree (children and slots). */
export function applyOverrides(
  blocks: readonly BlockNode[],
  overrides?: BlockOverrides,
): BlockNode[] {
  const map = overrides && typeof overrides === "object" ? overrides : undefined
  const walk = (nodes: readonly BlockNode[]): BlockNode[] =>
    nodes.map((node) => {
      const patch = map?.[node._key]
      const attrs = patch && typeof patch === "object" ? { ...node.attrs, ...patch } : node.attrs
      const next: BlockNode = patch ? { ...node, attrs } : { ...node }
      if (node.children) next.children = walk(node.children)
      if (node.slots) {
        next.slots = Object.fromEntries(
          Object.entries(node.slots).map(([name, list]) => [name, walk(list)]),
        )
      }
      return next
    })
  return walk(blocks)
}
