// Immutable block tree operations (docs/07 §4.2, §4.4); every function returns a new tree.
import {
  type BlockNode,
  type BlockRegistry,
  fromPlainText,
  newKey,
  type RichText,
} from "@wa/blocks"

export type Tree = BlockNode[]

/** Where a block sits: the parent's key (`null` for the top level) and its index there. */
export interface Place {
  parent: string | null
  index: number
}

export function locate(blocks: Tree, key: string, parent: string | null = null): Place | null {
  for (const [index, node] of blocks.entries()) {
    if (node._key === key) return { parent, index }
    const inner = node.children && locate(node.children, key, node._key)
    if (inner) return inner
  }
  return null
}

export function findBlock(blocks: Tree, key: string): BlockNode | null {
  for (const node of blocks) {
    if (node._key === key) return node
    const inner = node.children && findBlock(node.children, key)
    if (inner) return inner
  }
  return null
}

/** Replaces the child list of `parent` (`null` = top level) with `edit(list)`. */
function editList(blocks: Tree, parent: string | null, edit: (list: Tree) => Tree): Tree {
  if (parent === null) return edit(blocks)
  return blocks.map((node) => {
    if (node._key === parent) return { ...node, children: edit(node.children ?? []) }
    return node.children ? { ...node, children: editList(node.children, parent, edit) } : node
  })
}

export function insertAt(blocks: Tree, place: Place, nodes: BlockNode[]): Tree {
  return editList(blocks, place.parent, (list) => [
    ...list.slice(0, place.index),
    ...nodes,
    ...list.slice(place.index),
  ])
}

export function replaceBlock(blocks: Tree, key: string, nodes: BlockNode[]): Tree {
  const place = locate(blocks, key)
  if (!place) return blocks
  return editList(blocks, place.parent, (list) => [
    ...list.slice(0, place.index),
    ...nodes,
    ...list.slice(place.index + 1),
  ])
}

export const removeBlock = (blocks: Tree, key: string) => replaceBlock(blocks, key, [])

export function updateBlock(blocks: Tree, key: string, edit: (node: BlockNode) => BlockNode): Tree {
  const node = findBlock(blocks, key)
  return node ? replaceBlock(blocks, key, [edit(node)]) : blocks
}

/** Moves a block one step up (`-1`) or down (`1`) among its siblings. */
export function moveBlock(blocks: Tree, key: string, delta: number): Tree {
  const place = locate(blocks, key)
  if (!place) return blocks
  return editList(blocks, place.parent, (list) => {
    const target = place.index + delta
    if (target < 0 || target >= list.length) return list
    const next = [...list]
    const [node] = next.splice(place.index, 1)
    if (node) next.splice(target, 0, node)
    return next
  })
}

function cloneValue<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item) => cloneValue(item)) as T
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, inner]) => [
        key,
        cloneValue(inner),
      ]),
    ) as T
  }
  return value
}

/** A deep copy with fresh keys (works on Svelte state proxies too, unlike structuredClone). */
export function cloneBlock(node: BlockNode): BlockNode {
  const copy: BlockNode = { ...cloneValue(node), _key: newKey() }
  if (copy.children) copy.children = copy.children.map(cloneBlock)
  return copy
}

export function duplicateBlock(blocks: Tree, key: string): { blocks: Tree; key: string | null } {
  const place = locate(blocks, key)
  const node = findBlock(blocks, key)
  if (!place || !node) return { blocks, key: null }
  const copy = cloneBlock(node)
  return { blocks: insertAt(blocks, { ...place, index: place.index + 1 }, [copy]), key: copy._key }
}

const emptyText = (): RichText => fromPlainText("")

/** Starting attrs and children for a new block of `type`. */
export function createBlock(registry: BlockRegistry, type: string, text?: RichText): BlockNode {
  const definition = registry.get(type)
  const node: BlockNode = {
    _type: type,
    _key: newKey(),
    _version: definition?.version ?? 1,
    attrs: {},
  }
  switch (type) {
    case "core/paragraph":
    case "core/list-item":
      node.attrs = { text: text ?? emptyText() }
      break
    case "core/heading":
      node.attrs = { level: 2, text: text ?? emptyText() }
      break
    case "core/list":
      node.attrs = { ordered: false }
      node.children = [createBlock(registry, "core/list-item", text)]
      break
    case "core/quote":
      node.children = [createBlock(registry, "core/paragraph", text)]
      break
    case "core/image":
      node.attrs = { url: "", alt: "" }
      break
    case "core/group":
      node.attrs = { tagName: "div" }
      node.children = []
      break
    case "core/html":
      node.attrs = { content: "" }
      break
    default: {
      const parsed = definition?.attrs.safeParse({})
      if (parsed?.success) node.attrs = parsed.data
      if (definition?.allowedBlocks) node.children = []
    }
  }
  return node
}
