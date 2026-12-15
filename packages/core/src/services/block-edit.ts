// Block tree operations for the MCP `content.blocks.*` tools (docs/09 §5): insert, update, remove
// and move blocks by `_key`, returning a new tree that `updateEntry` validates and revisions.
import type { BlockNode } from "@wa/blocks"
import { msg } from "../msg.ts"
import { ServiceError } from "./context.ts"

export type BlockPosition = "before" | "after" | "inside-start" | "inside-end"

interface Located {
  list: BlockNode[]
  index: number
  node: BlockNode
  parent: BlockNode | null
}

function clone(blocks: readonly BlockNode[]): BlockNode[] {
  return JSON.parse(JSON.stringify(blocks)) as BlockNode[]
}

function locate(blocks: BlockNode[], key: string): Located | null {
  const visit = (list: BlockNode[], parent: BlockNode | null): Located | null => {
    for (let index = 0; index < list.length; index += 1) {
      const node = list[index]
      if (!node) continue
      if (node._key === key) return { list, index, node, parent }
      if (node.children?.length) {
        const found = visit(node.children, node)
        if (found) return found
      }
      if (node.slots) {
        for (const slot of Object.values(node.slots)) {
          const found = visit(slot, node)
          if (found) return found
        }
      }
    }
    return null
  }
  return visit(blocks, null)
}

function contains(node: BlockNode, key: string): boolean {
  if (node._key === key) return true
  if (node.children?.some((child) => contains(child, key))) return true
  return Object.values(node.slots ?? {}).some((slot) => slot.some((child) => contains(child, key)))
}

const notFound = () => new ServiceError(404, "NOT_FOUND", msg("Block not found."))

function insertAt(target: Located, block: BlockNode, position: BlockPosition): void {
  if (position === "before") {
    target.list.splice(target.index, 0, block)
    return
  }
  if (position === "after") {
    target.list.splice(target.index + 1, 0, block)
    return
  }
  target.node.children ??= []
  if (position === "inside-start") target.node.children.unshift(block)
  else target.node.children.push(block)
}

/** Inserts a block at root end or relative to `targetKey`. */
export function insertBlock(
  blocks: readonly BlockNode[],
  input: { block: Record<string, unknown>; targetKey?: string; position?: BlockPosition },
): BlockNode[] {
  const tree = clone(blocks)
  const block = input.block as unknown as BlockNode
  const position = input.position ?? (input.targetKey ? "inside-end" : "after")
  if (!input.targetKey) {
    tree.push(block)
    return tree
  }
  const target = locate(tree, input.targetKey)
  if (!target) throw notFound()
  insertAt(target, block, position)
  return tree
}

/** Patches attrs/className of one block, or replaces it while keeping its `_key`. */
export function updateBlock(
  blocks: readonly BlockNode[],
  input: {
    key: string
    attrs?: Record<string, unknown>
    className?: string | null
    block?: Record<string, unknown>
  },
): BlockNode[] {
  if (!input.block && input.attrs === undefined && input.className === undefined) {
    throw new ServiceError(422, "VALIDATION_ERROR", msg("Provide attrs, className or block."))
  }
  const tree = clone(blocks)
  const target = locate(tree, input.key)
  if (!target) throw notFound()
  if (input.block) {
    const replacement = { ...(input.block as unknown as BlockNode), _key: target.node._key }
    target.list[target.index] = replacement
  } else {
    if (input.attrs) target.node.attrs = { ...target.node.attrs, ...input.attrs }
    if (input.className !== undefined) {
      if (input.className === null || input.className.trim() === "") delete target.node.className
      else target.node.className = input.className
    }
  }
  return tree
}

/** Removes one block; children leave with it. */
export function removeBlock(blocks: readonly BlockNode[], key: string): BlockNode[] {
  const tree = clone(blocks)
  const target = locate(tree, key)
  if (!target) throw notFound()
  target.list.splice(target.index, 1)
  return tree
}

/** Moves one block relative to another (or to the root end when `targetKey` is omitted). */
export function moveBlock(
  blocks: readonly BlockNode[],
  input: { key: string; targetKey?: string; position?: BlockPosition },
): BlockNode[] {
  const tree = clone(blocks)
  const source = locate(tree, input.key)
  if (!source) throw notFound()
  if (input.targetKey) {
    if (input.targetKey === input.key) {
      throw new ServiceError(
        422,
        "VALIDATION_ERROR",
        msg("A block cannot move relative to itself."),
      )
    }
    if (contains(source.node, input.targetKey)) {
      throw new ServiceError(422, "VALIDATION_ERROR", msg("A block cannot move inside itself."))
    }
  }
  const [node] = source.list.splice(source.index, 1)
  if (!node) throw notFound()
  if (!input.targetKey) {
    tree.push(node)
    return tree
  }
  const target = locate(tree, input.targetKey)
  if (!target) throw notFound()
  insertAt(target, node, input.position ?? "before")
  return tree
}
