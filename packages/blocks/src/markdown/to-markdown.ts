// Block document → Markdown (docs/07 §4.9). Blocks with a native Markdown form are written as
// Markdown; everything else (and anything that would not parse back identically) becomes a
// `:::wa{type="…"}` container directive whose first child is a ```json fence holding
// `attrs`/`style`/`className`, followed by the block's children as Markdown.
import type { BlockContent, ListItem, RootContent } from "mdast"
import { directiveToMarkdown } from "mdast-util-directive"
import { gfmToMarkdown } from "mdast-util-gfm"
import { toMarkdown as serializeMarkdown } from "mdast-util-to-markdown"
import type { BlockRegistry } from "../define.ts"
import type { BlockNode } from "../document.ts"
import type { RichText } from "../rich-text.ts"
import { DIRECTIVE, fromMarkdown } from "./from-markdown.ts"
import { toPhrasing } from "./inline.ts"
import { sameBlocks } from "./same.ts"

const serialize = (children: RootContent[]) =>
  serializeMarkdown(
    { type: "root", children },
    {
      bullet: "-",
      fences: true,
      listItemIndent: "one",
      extensions: [gfmToMarkdown(), directiveToMarkdown()],
    },
  )

export function toMarkdown(blocks: BlockNode[], registry: BlockRegistry): string {
  return serialize(blocks.map((block) => toMdast(block, registry)))
}

function toMdast(block: BlockNode, registry: BlockRegistry): RootContent {
  const native = nativeOf(block, registry)
  if (native && parsesBack(block, native, registry)) return native
  return directiveOf(block, registry)
}

/** Lossless check: the native form must parse back to the same block. */
function parsesBack(block: BlockNode, node: RootContent, registry: BlockRegistry): boolean {
  try {
    return sameBlocks(fromMarkdown(serialize([node]), registry), [block])
  } catch {
    return false
  }
}

/** True when every attribute other than `keys` is unset. */
const only = (block: BlockNode, ...keys: string[]) =>
  !block.style &&
  !block.className &&
  Object.entries(block.attrs).every(([key, value]) => value === undefined || keys.includes(key))

function nativeOf(block: BlockNode, registry: BlockRegistry): RootContent | null {
  const { attrs } = block
  switch (block._type) {
    case "core/paragraph": {
      const children = only(block, "text") && toPhrasing(attrs.text as RichText)
      return children ? { type: "paragraph", children } : null
    }
    case "core/heading": {
      const children = only(block, "level", "text") && toPhrasing(attrs.text as RichText)
      const depth = attrs.level as 1 | 2 | 3 | 4 | 5 | 6
      return children ? { type: "heading", depth, children } : null
    }
    case "core/list": {
      if (!only(block, "ordered", "start")) return null
      const items = (block.children ?? []).map((item) => listItemOf(item, registry))
      if (items.some((item) => !item)) return null
      const ordered = attrs.ordered === true
      const start = typeof attrs.start === "number" ? attrs.start : undefined
      return { type: "list", ordered, start, spread: false, children: items as ListItem[] }
    }
    case "core/quote":
      if (!only(block)) return null
      return {
        type: "blockquote",
        children: (block.children ?? []).map((child) => toMdast(child, registry) as BlockContent),
      }
    case "core/image":
      if (!only(block, "url", "alt", "title") || typeof attrs.url !== "string") return null
      return {
        type: "paragraph",
        children: [
          {
            type: "image",
            url: attrs.url,
            alt: String(attrs.alt ?? ""),
            title: attrs.title as string,
          },
        ],
      }
    case "core/html":
      return only(block, "content") ? { type: "html", value: String(attrs.content) } : null
    default:
      return null
  }
}

function listItemOf(item: BlockNode, registry: BlockRegistry): ListItem | null {
  if (item._type !== "core/list-item" || !only(item, "text")) return null
  const children = toPhrasing(item.attrs.text as RichText)
  const lists = (item.children ?? []).map((child) =>
    child._type === "core/list" ? nativeOf(child, registry) : null,
  )
  if (!children || lists.some((list) => !list)) return null
  return {
    type: "listItem",
    spread: false,
    children: [{ type: "paragraph", children }, ...(lists as BlockContent[])],
  }
}

function directiveOf(block: BlockNode, registry: BlockRegistry): RootContent {
  const data: Record<string, unknown> = { attrs: block.attrs }
  if (block.style) data.style = block.style
  if (block.className !== undefined) data.className = block.className
  return {
    type: "containerDirective",
    name: DIRECTIVE,
    attributes: { type: block._type },
    children: [
      { type: "code", lang: "json", value: JSON.stringify(data, null, 2) },
      ...(block.children ?? []).map((child) => toMdast(child, registry) as BlockContent),
    ],
  }
}
