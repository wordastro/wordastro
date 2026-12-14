// Rich text: Portable-Text-style spans + marks + markDefs (docs/07 §2) and its converters.
// Markdown converters arrive with the editor piece (docs/07 §4.9).
import { z } from "zod"
import { KEY_PATTERN } from "./key.ts"

/** Decorator marks and the tag each renders as. */
export const DECORATORS = {
  strong: "strong",
  em: "em",
  code: "code",
  underline: "u",
  "strike-through": "s",
  sub: "sub",
  sup: "sup",
} as const

const SCHEMES = new Set(["http:", "https:", "mailto:", "tel:"])

/** http(s), mailto, tel or a relative URL; no control characters, no `javascript:` and friends. */
export function isSafeHref(href: string): boolean {
  if (href.length === 0 || href.length > 2048) return false
  // Browsers drop tabs/newlines inside a scheme ("java\tscript:"), so any control character fails.
  if ([...href].some((ch) => ch < " " || ch === "\u007f")) return false
  const scheme = /^\s*([a-z][a-z0-9+.-]*:)/i.exec(href)?.[1]
  return scheme ? SCHEMES.has(scheme.toLowerCase()) : true
}

export const safeHref = () =>
  z.string().refine(isSafeHref, { message: "Only http(s), mailto, tel or relative links" })

const markKey = z.string().regex(KEY_PATTERN)

export const linkDefSchema = z.object({
  _key: markKey,
  _type: z.literal("link"),
  href: safeHref(),
  target: z.literal("_blank").optional(),
  rel: z
    .string()
    .regex(/^[a-z]+( [a-z]+)*$/)
    .max(100)
    .optional(),
})

export const spanSchema = z.object({
  text: z.string().max(100_000),
  marks: z.array(z.string().max(64)).max(20).default([]),
})

const richTextSchema = z
  .object({
    spans: z.array(spanSchema).max(5_000),
    markDefs: z.array(linkDefSchema).max(1_000).default([]),
  })
  .superRefine((value, ctx) => {
    const defs = new Set(value.markDefs.map((def) => `${def._type}:${def._key}`))
    value.spans.forEach((span, i) => {
      span.marks.forEach((mark, j) => {
        if (mark in DECORATORS || defs.has(mark)) return
        ctx.addIssue({
          code: "custom",
          path: ["spans", i, "marks", j],
          message: `Unknown mark "${mark}"`,
        })
      })
    })
  })

/** Zod helper for a rich text attribute (`text: richText()`). */
export const richText = () => richTextSchema

export type Span = z.output<typeof spanSchema>
export type LinkDef = z.output<typeof linkDefSchema>
export type RichText = z.output<typeof richTextSchema>

export function fromPlainText(text: string): RichText {
  return { spans: text ? [{ text, marks: [] }] : [], markDefs: [] }
}

export function toPlainText(value: RichText | undefined | null): string {
  return value ? value.spans.map((span) => span.text).join("") : ""
}

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
}

export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (ch) => ESCAPES[ch] ?? ch)

/** Escaped HTML: every text and attribute is escaped, only decorator tags and safe links are emitted. */
export function toHtml(value: RichText | undefined | null): string {
  if (!value) return ""
  const links = new Map(value.markDefs.map((def) => [`${def._type}:${def._key}`, def]))
  let html = ""
  for (const span of value.spans) {
    let out = escapeHtml(span.text).replace(/\n/g, "<br>")
    for (const mark of span.marks) {
      const tag = DECORATORS[mark as keyof typeof DECORATORS]
      if (tag) out = `<${tag}>${out}</${tag}>`
      const link = links.get(mark)
      if (link && isSafeHref(link.href)) out = `${anchorOpen(link)}${out}</a>`
    }
    html += out
  }
  return html
}

function anchorOpen(link: LinkDef): string {
  let attrs = ` href="${escapeHtml(link.href.trim())}"`
  if (link.target) {
    const rel = new Set([...(link.rel?.split(" ") ?? []), "noopener"])
    attrs += ` target="_blank" rel="${escapeHtml([...rel].join(" "))}"`
  } else if (link.rel) attrs += ` rel="${escapeHtml(link.rel)}"`
  return `<a${attrs}>`
}
