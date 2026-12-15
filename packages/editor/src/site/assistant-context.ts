// Concise design state for the AI assistant (docs/09 §2.4): selected block, its position in
// the tree, and the default insertion rule, so replies name the exact target and whether new
// content goes before or after it.
import type { BlockNode, RichText } from "@wa/blocks"
import type { ComponentCatalogItem, PatternCatalogItem } from "../context.ts"
import type { CanvasSelection } from "./protocol.ts"

interface Located {
  node: BlockNode
  parent: BlockNode | null
  index: number
  siblings: number
}

function textOf(node: BlockNode): string {
  const rich = node.attrs.text as RichText | undefined
  const text = rich?.spans
    ?.map((span) => span.text ?? "")
    .join(" ")
    .replace(/\s+/g, " ")
    .trim()
  if (text) return text.length > 120 ? `${text.slice(0, 117)}...` : text
  if (node._type === "core/navigation") return `menu: ${String(node.attrs.menuRef ?? "primary")}`
  return ""
}

function locate(
  blocks: readonly BlockNode[],
  key: string,
  parent: BlockNode | null = null,
): Located | null {
  const index = blocks.findIndex((node) => node._key === key)
  if (index >= 0) {
    const node = blocks[index]
    return node ? { node, parent, index, siblings: blocks.length } : null
  }
  for (const node of blocks) {
    if (!node.children) continue
    const hit = locate(node.children, key, node)
    if (hit) return hit
  }
  return null
}

function describe(node: BlockNode): string {
  const text = textOf(node)
  return `${node._type}${text ? ` "${text}"` : ""}`
}

export interface AssistantCatalog {
  components?: ComponentCatalogItem[]
  patterns?: PatternCatalogItem[]
}

export function assistantContext(
  content: string,
  selected: CanvasSelection | null,
  catalog: AssistantCatalog = {},
): string | undefined {
  let blocks: BlockNode[]
  try {
    const parsed: unknown = JSON.parse(content)
    if (!Array.isArray(parsed)) return undefined
    blocks = parsed as BlockNode[]
  } catch {
    return undefined
  }
  if (blocks.length === 0) return "Design: empty homepage block tree."
  const lines = [
    `Design: homepage block tree with ${blocks.length} top-level block(s).`,
    `Top-level order: ${blocks.slice(0, 12).map(describe).join(" | ")}`,
  ]
  if (selected) {
    const hit = locate(blocks, selected.key)
    if (hit) {
      const position = `${hit.index + 1} of ${hit.siblings}`
      const inside = hit.parent ? `inside ${describe(hit.parent)}` : "at the top level"
      lines.push(
        `Selected block: ${describe(hit.node)} (key "${hit.node._key}"), ${inside}, position ${position}.`,
      )
      if (hit.node.style) {
        lines.push(`Selected style: ${JSON.stringify(hit.node.style).slice(0, 500)}`)
      }
    } else {
      lines.push(`Selected block: ${selected.title} (${selected.type}).`)
    }
  } else {
    lines.push("Selected block: none.")
  }
  if (catalog.components?.length) {
    const list = catalog.components.slice(0, 12).map((component) => {
      const props = component.props
        .slice(0, 6)
        .map((prop) => `${prop.name}:${prop.type}`)
        .join(", ")
      const badge = component.overriddenBy || component.source === "compiled" ? "D" : "T"
      return `${component.name} [${badge}]${props ? ` (${props})` : ""}`
    })
    lines.push(`Available components: ${list.join("; ")}`)
  }
  if (catalog.patterns?.length) {
    const names = catalog.patterns
      .slice(0, 12)
      .map((pattern) => `${pattern.title}${pattern.synced ? " (synced)" : ""}`)
    lines.push(`Available patterns: ${names.join("; ")}`)
  }
  lines.push(
    "Default insertion rule: new content goes AFTER the selected block (before its next sibling) unless the user says before; without a selection it goes at the end of the top-level tree.",
  )
  return lines.join("\n").slice(0, 3800)
}
