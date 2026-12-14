// Loading stored (or just-rejected) content into the editor, and mapping 422 paths to blocks.
import { type BlockNode, KEY_PATTERN, newKey } from "@wa/blocks"
import type { Tree } from "./tree.ts"

/**
 * Gives every block a unique `_key` and the envelope defaults; the editor needs keys for selection.
 * Content is otherwise kept as is: after a failed save it is what the user wrote, issues included.
 */
export function loadBlocks(raw: unknown, keys = new Set<string>()): Tree {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((item): BlockNode[] => {
    if (typeof item !== "object" || item === null) return []
    const node = item as Partial<BlockNode>
    let key = typeof node._key === "string" && KEY_PATTERN.test(node._key) ? node._key : ""
    while (!key || keys.has(key)) key = newKey()
    keys.add(key)
    const out: BlockNode = {
      ...node,
      _type: String(node._type ?? ""),
      _key: key,
      _version: typeof node._version === "number" ? node._version : 1,
      attrs: typeof node.attrs === "object" && node.attrs ? node.attrs : {},
    }
    if (node.children !== undefined) out.children = loadBlocks(node.children, keys)
    return [out]
  })
}

/**
 * `content.0.children.1.attrs.url` → the key of block 0 → child 1. Issues that point at no block
 * land under `""`.
 */
export function issuesByKey(blocks: Tree, fields: Record<string, string>): Map<string, string[]> {
  const out = new Map<string, string[]>()
  for (const [path, message] of Object.entries(fields)) {
    if (path !== "content" && !path.startsWith("content.")) continue
    const parts = path.split(".").slice(1)
    let list: Tree | undefined = blocks
    let key = ""
    while (list && parts.length > 0 && /^\d+$/.test(parts[0] ?? "")) {
      const node: BlockNode | undefined = list[Number(parts.shift())]
      if (!node) break
      key = node._key
      if (parts[0] !== "children") break
      parts.shift()
      list = node.children
    }
    out.set(key, [...(out.get(key) ?? []), message])
  }
  return out
}
