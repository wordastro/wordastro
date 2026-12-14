// Color palette suggestions and application for the appearance editor (docs/09 §2.5): palettes
// are derived from the design's current cover accent, and applying one writes real block styles
// (or the cover overlay) so the canvas re-renders with the chosen colors.
import type { BlockNode, StyleValue } from "@wa/blocks"

export interface PaletteColors {
  background: string
  text: string
  accent: string
  muted: string
}

export interface Palette {
  id: string
  name: string
  colors: PaletteColors
}

export type PaletteScope = "selected" | "site"
export type ColorRole = "text" | "background" | "accent"

const TEXT_BLOCKS = new Set([
  "core/heading",
  "core/paragraph",
  "core/quote",
  "core/list-item",
  "core/list",
])

export function canColorBlock(type: string): boolean {
  return TEXT_BLOCKS.has(type) || type === "core/group" || type === "core/cover"
}

const hex = (value: unknown): string | null =>
  typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value.trim())
    ? value.trim().toLowerCase()
    : null

function rgb(value: string): [number, number, number] {
  return [
    Number.parseInt(value.slice(1, 3), 16),
    Number.parseInt(value.slice(3, 5), 16),
    Number.parseInt(value.slice(5, 7), 16),
  ]
}

function toHex(channel: number): string {
  return Math.max(0, Math.min(255, Math.round(channel)))
    .toString(16)
    .padStart(2, "0")
}

/** Mixes `from` toward `to`; `weight` is the share of `to` (0…1). */
export function mixColor(from: string, to: string, weight: number): string {
  const a = rgb(from)
  const b = rgb(to)
  const amount = Math.max(0, Math.min(1, weight))
  return `#${a.map((value, index) => toHex(value + ((b[index] ?? value) - value) * amount)).join("")}`
}

/** The site's current cover accent (first hex cover overlay), or the sample warm orange. */
export function designAccent(blocks: readonly BlockNode[]): string {
  for (const block of blocks) {
    if (block._type === "core/cover") {
      const found = hex(block.attrs.overlayColor)
      if (found) return found
    }
    if (block.children) {
      const nested = designAccent(block.children)
      if (nested !== "#e8865e") return nested
    }
  }
  return "#e8865e"
}

export function suggestPalettes(blocks: readonly BlockNode[]): Palette[] {
  const accent = designAccent(blocks)
  return [
    {
      id: "current",
      name: "Ridge Accent",
      colors: {
        background: mixColor(accent, "#ffffff", 0.9),
        text: mixColor(accent, "#111111", 0.82),
        accent,
        muted: mixColor(accent, "#6b7280", 0.55),
      },
    },
    {
      id: "forest",
      name: "Forest & Grey",
      colors: { background: "#f4f5f2", text: "#1f2421", accent: "#2f6b4f", muted: "#6b7280" },
    },
    {
      id: "ink",
      name: "Ink & Sand",
      colors: { background: "#faf7f0", text: "#1c1917", accent: "#b45309", muted: "#78716c" },
    },
    {
      id: "sea",
      name: "Sea & Slate",
      colors: { background: "#f4f8fb", text: "#12212b", accent: "#0e7490", muted: "#64748b" },
    },
  ]
}

function withColors(node: BlockNode, text?: string, background?: string): BlockNode {
  const style: Record<string, StyleValue> = { ...(node.style ?? {}) }
  const current =
    typeof style.color === "object" && style.color !== null
      ? { ...(style.color as Record<string, StyleValue>) }
      : {}
  if (text) current.text = text
  if (background) current.background = background
  style.color = current
  return { ...node, style }
}

function colorNode(node: BlockNode, colors: PaletteColors): BlockNode {
  if (node._type === "core/cover") {
    return withColors(
      { ...node, attrs: { ...node.attrs, overlayColor: colors.accent } },
      colors.text,
    )
  }
  if (node._type === "core/group") return withColors(node, colors.text, colors.background)
  if (TEXT_BLOCKS.has(node._type)) return withColors(node, colors.text)
  return node
}

function findAndColor(
  list: readonly BlockNode[],
  key: string,
  colors: PaletteColors,
): BlockNode[] | null {
  let found = false
  const update = (nodes: readonly BlockNode[]): BlockNode[] =>
    nodes.map((node) => {
      if (node._key === key) {
        found = true
        return colorNode(node, colors)
      }
      if (!node.children) return node
      return { ...node, children: update(node.children) }
    })
  const out = update(list)
  return found ? out : null
}

/** Applies `colors` to the selected block (`key`) or to the top-level site blocks. */
export function applyPalette(
  blocks: readonly BlockNode[],
  key: string | null,
  colors: PaletteColors,
): BlockNode[] | null {
  if (key) return findAndColor(blocks, key, colors)
  return blocks.map((node) => colorNode(node, colors))
}

function findAndSet(
  list: readonly BlockNode[],
  key: string,
  role: ColorRole,
  color: string,
): BlockNode[] | null {
  let found = false
  const update = (nodes: readonly BlockNode[]): BlockNode[] =>
    nodes.map((node) => {
      if (node._key === key) {
        found = true
        if (role === "accent")
          return node._type === "core/cover"
            ? { ...node, attrs: { ...node.attrs, overlayColor: color } }
            : node
        return role === "text" ? withColors(node, color) : withColors(node, undefined, color)
      }
      if (!node.children) return node
      return { ...node, children: update(node.children) }
    })
  const out = update(list)
  return found ? out : null
}

/** Applies one custom color role to the selected block (`key`) or the top-level site blocks. */
export function applyColor(
  blocks: readonly BlockNode[],
  key: string | null,
  role: ColorRole,
  color: string,
): BlockNode[] | null {
  if (key) return findAndSet(blocks, key, role, color)
  return blocks.map((node) => {
    if (role === "accent")
      return node._type === "core/cover"
        ? { ...node, attrs: { ...node.attrs, overlayColor: color } }
        : node
    if (role === "text")
      return TEXT_BLOCKS.has(node._type) ||
        node._type === "core/group" ||
        node._type === "core/cover"
        ? withColors(node, color)
        : node
    if (node._type === "core/cover" || node._type === "core/image") return node
    return withColors(node, undefined, color)
  })
}
