// Portable Text spans + markDefs ⇄ ProseMirror JSON (docs/07 §4.11). TipTap JSON is never stored.
import {
  type DECORATORS,
  isSafeHref,
  type LinkDef,
  newKey,
  type RichText,
  type Span,
} from "@wa/blocks"

export interface PmMark {
  type: string
  attrs?: Record<string, unknown>
}
export interface PmNode {
  type: string
  text?: string
  marks?: PmMark[]
  content?: PmNode[]
  attrs?: Record<string, unknown>
}

type Decorator = keyof typeof DECORATORS

/** Stored decorator → TipTap mark name. */
export const MARKS: Record<Decorator, string> = {
  strong: "bold",
  em: "italic",
  code: "code",
  underline: "underline",
  "strike-through": "strike",
  sub: "subscript",
  sup: "superscript",
}
const FROM_PM = new Map(Object.entries(MARKS).map(([stored, pm]) => [pm, stored]))
const ORDER = Object.keys(MARKS)

function toPmMarks(marks: string[], links: Map<string, LinkDef>): PmMark[] {
  return marks.flatMap((mark): PmMark[] => {
    const pm = MARKS[mark as Decorator]
    if (pm) return [{ type: pm }]
    const link = links.get(mark)
    if (!link || !isSafeHref(link.href)) return [] // shortcut: unknown marks show as plain text; keep them once plugins add marks.
    return [
      {
        type: "link",
        attrs: {
          href: link.href,
          target: link.target ?? null,
          rel: link.rel ?? null,
          key: link._key,
        },
      },
    ]
  })
}

export function toProseMirror(value: RichText | null | undefined): PmNode {
  const links = new Map((value?.markDefs ?? []).map((def) => [`link:${def._key}`, def]))
  const content: PmNode[] = []
  for (const span of value?.spans ?? []) {
    const marks = toPmMarks(span.marks ?? [], links)
    span.text.split("\n").forEach((part, index) => {
      const marked = marks.length ? { marks } : {}
      if (index > 0) content.push({ type: "hardBreak", ...marked })
      if (part) content.push({ type: "text", text: part, ...marked })
    })
  }
  return { type: "doc", content: [{ type: "paragraph", ...(content.length ? { content } : {}) }] }
}

const sameMarks = (a: string[], b: string[]) =>
  a.length === b.length && a.every((m, i) => m === b[i])

export function fromProseMirror(doc: PmNode): RichText {
  const spans: Span[] = []
  const markDefs: LinkDef[] = []
  const push = (text: string, marks: string[]) => {
    const last = spans.at(-1)
    if (last && sameMarks(last.marks, marks)) last.text += text
    else spans.push({ text, marks })
  }
  const linkMark = (attrs: Record<string, unknown> = {}) => {
    const href = String(attrs.href ?? "")
    const target = attrs.target === "_blank" ? ("_blank" as const) : undefined
    const rel = typeof attrs.rel === "string" && attrs.rel ? attrs.rel : undefined
    let key = typeof attrs.key === "string" && attrs.key ? attrs.key : newKey()
    const seen = markDefs.find((def) => def._key === key)
    if (seen && (seen.href !== href || seen.target !== target || seen.rel !== rel)) key = newKey()
    if (!markDefs.some((def) => def._key === key)) {
      markDefs.push({
        _key: key,
        _type: "link",
        href,
        ...(target ? { target } : {}),
        ...(rel ? { rel } : {}),
      })
    }
    return `link:${key}`
  }
  ;(doc.content ?? []).forEach((block, index) => {
    if (index > 0) push("\n", [])
    for (const node of block.content ?? []) {
      const text = node.type === "hardBreak" ? "\n" : node.type === "text" ? node.text : ""
      if (!text) continue
      const decorators: string[] = []
      const links: string[] = []
      for (const mark of node.marks ?? []) {
        const stored = FROM_PM.get(mark.type)
        if (stored) decorators.push(stored)
        else if (mark.type === "link" && isSafeHref(String(mark.attrs?.href ?? "")))
          links.push(linkMark(mark.attrs))
      }
      decorators.sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b))
      push(text, [...decorators, ...links])
    }
  })
  return { spans, markDefs }
}
