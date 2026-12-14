// Block transforms (docs/07 §4.4): text blocks turn into each other through their rich texts.
import type { BlockNode, BlockRegistry, RichText } from "@wa/blocks"
import { createBlock } from "./tree.ts"

/** The rich texts a block carries, in reading order. */
export function textsOf(node: BlockNode): RichText[] {
  const own = node.attrs.text as RichText | undefined
  const inner = (node.children ?? []).flatMap(textsOf)
  return own ? [own, ...inner] : inner
}

/** Types `node` may turn into: the registry `transforms.to` list. */
export function transformTargets(registry: BlockRegistry, node: BlockNode): string[] {
  return (registry.get(node._type)?.transforms?.to ?? []).filter((type) => registry.get(type))
}

/**
 * The blocks that replace `node` when it becomes `to`; the first keeps `node`'s key so selection
 * and comment anchors follow. Returns `null` when the registry does not allow the transform.
 */
export function transformBlock(
  registry: BlockRegistry,
  node: BlockNode,
  to: string,
): BlockNode[] | null {
  if (!transformTargets(registry, node).includes(to)) return null
  const texts = textsOf(node)
  if (texts.length === 0) texts.push({ spans: [], markDefs: [] })
  let out: BlockNode[]
  if (to === "core/list" || to === "core/quote") {
    const container = createBlock(registry, to)
    const child = to === "core/list" ? "core/list-item" : "core/paragraph"
    container.children = texts.map((text) => createBlock(registry, child, text))
    out = [container]
  } else {
    out = texts.map((text) => createBlock(registry, to, text))
  }
  const level = node.attrs.level
  for (const block of out) {
    if (to === "core/heading" && typeof level === "number") block.attrs.level = level
    if (node.style) block.style = node.style
    if (node.className) block.className = node.className
  }
  const [first] = out
  if (first) first._key = node._key
  return out
}
