// Rich text spans ⇄ mdast phrasing content (docs/07 §4.9). Marks are ordered outermost first.
import type { Nodes, PhrasingContent } from "mdast"
import { newKey } from "../key.ts"
import { isSafeHref, type LinkDef, type RichText, type Span } from "../rich-text.ts"

/** Source text and link definitions of the document being parsed. */
export interface ParseContext {
  source: string
  definitions: Map<string, string>
}

/** The Markdown source a node was parsed from (used for constructs we keep as plain text). */
export const sourceOf = (node: Nodes, ctx: ParseContext) =>
  ctx.source.slice(node.position?.start.offset ?? 0, node.position?.end.offset ?? 0)

const NATIVE = { strong: "strong", em: "emphasis", "strike-through": "delete" } as const

/** `null` when a mark or link has no Markdown form (underline, sub, sup, link target/rel). */
export function toPhrasing(value: RichText): PhrasingContent[] | null {
  const links = new Map(value.markDefs.map((def) => [`link:${def._key}`, def]))
  const walk = (spans: Span[]): PhrasingContent[] | null => {
    const out: PhrasingContent[] = []
    for (let i = 0; i < spans.length; ) {
      const mark = spans[i]?.marks[0]
      let end = i + 1
      if (mark) while (end < spans.length && spans[end]?.marks[0] === mark) end++
      const run = spans.slice(i, end)
      i = end
      if (!mark) {
        run[0]?.text.split("\n").forEach((text, n) => {
          if (n > 0) out.push({ type: "break" })
          if (text) out.push({ type: "text", value: text })
        })
        continue
      }
      const inner = run.map((span) => ({ text: span.text, marks: span.marks.slice(1) }))
      if (mark === "code") {
        if (inner.some((span) => span.marks.length > 0 || span.text.includes("\n"))) return null
        out.push({ type: "inlineCode", value: inner.map((span) => span.text).join("") })
        continue
      }
      const children = walk(inner)
      if (!children) return null
      if (mark in NATIVE) {
        out.push({ type: NATIVE[mark as keyof typeof NATIVE], children } as PhrasingContent)
        continue
      }
      const link = links.get(mark)
      if (!link || link.target || link.rel) return null
      out.push({ type: "link", url: link.href, children } as PhrasingContent)
    }
    return out
  }
  return walk(value.spans)
}

export function fromPhrasing(nodes: PhrasingContent[], ctx: ParseContext): RichText {
  const spans: Span[] = []
  const markDefs: LinkDef[] = []
  const push = (text: string, marks: string[]) => {
    if (!text) return
    const last = spans.at(-1)
    if (last && last.marks.join(" ") === marks.join(" ")) last.text += text
    else spans.push({ text, marks })
  }
  const walk = (list: PhrasingContent[], marks: string[]) => {
    for (const node of list) {
      switch (node.type) {
        case "text":
          push(node.value, marks)
          break
        case "break":
          push("\n", marks)
          break
        case "inlineCode":
          push(node.value, [...marks, "code"])
          break
        case "strong":
          walk(node.children, [...marks, "strong"])
          break
        case "emphasis":
          walk(node.children, [...marks, "em"])
          break
        case "delete":
          walk(node.children, [...marks, "strike-through"])
          break
        case "link":
        case "linkReference": {
          const href =
            node.type === "link" ? node.url : (ctx.definitions.get(node.identifier) ?? "")
          // Bare URLs (GFM autolink literals) stay text, so plain text round-trips unchanged.
          const literal = node.type === "link" && !/^[[<]/.test(sourceOf(node, ctx))
          if (literal || !isSafeHref(href)) {
            walk(node.children, marks)
            break
          }
          const key = newKey()
          markDefs.push({ _key: key, _type: "link", href })
          walk(node.children, [...marks, `link:${key}`])
          break
        }
        case "html":
          push(/^<br\s*\/?>$/i.test(node.value) ? "\n" : node.value, marks)
          break
        case "image":
        case "imageReference":
          push(node.alt ?? "", marks)
          break
        default:
          // shortcut: footnotes and text directives stay as their source text; map them when blocks exist.
          push(sourceOf(node, ctx), marks)
      }
    }
  }
  walk(nodes, [])
  return { spans, markDefs }
}
