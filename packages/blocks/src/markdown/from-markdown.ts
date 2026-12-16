// Markdown → block document (docs/07 §4.9). The result always goes through validateDocument.

import type {
  Image,
  ImageReference,
  List,
  ListItem,
  Nodes,
  PhrasingContent,
  RootContent,
} from "mdast"
import type { ContainerDirective } from "mdast-util-directive"
import { directiveFromMarkdown } from "mdast-util-directive"
import { fromMarkdown as parseMarkdown } from "mdast-util-from-markdown"
import { gfmFromMarkdown } from "mdast-util-gfm"
import { directive } from "micromark-extension-directive"
import { gfm } from "micromark-extension-gfm"
import type { BlockRegistry } from "../define.ts"
import type { BlockNode } from "../document.ts"
import { escapeHtml, fromPlainText, isSafeHref, type RichText } from "../rich-text.ts"
import { type DocumentIssue, type ValidateOptions, validateDocument } from "../validate.ts"
import { fromPhrasing, type ParseContext, sourceOf } from "./inline.ts"

/** Name of the container directive that carries blocks without a Markdown form. */
export const DIRECTIVE = "wa"

export class MarkdownError extends Error {
  readonly issues: DocumentIssue[]
  constructor(issues: DocumentIssue[]) {
    super(issues.map((issue) => `${issue.path || "document"}: ${issue.message}`).join("; "))
    this.issues = issues
  }
}

type Raw = Record<string, unknown>

export function parseMarkdownTree(md: string) {
  return parseMarkdown(md, {
    extensions: [gfm(), directive()],
    mdastExtensions: [gfmFromMarkdown(), directiveFromMarkdown()],
  })
}

/** Parses Markdown into validated blocks; throws `MarkdownError` when a `:::wa` payload is invalid. */
export function fromMarkdown(
  md: string,
  registry: BlockRegistry,
  options?: ValidateOptions,
): BlockNode[] {
  const tree = parseMarkdownTree(md)
  const ctx: ParseContext = { source: md, definitions: new Map() }
  const collect = (node: Nodes) => {
    if (node.type === "definition") ctx.definitions.set(node.identifier, node.url)
    if ("children" in node) for (const child of node.children) collect(child)
  }
  collect(tree)
  const result = validateDocument(flow(tree.children, ctx), registry, options)
  if (!result.ok) throw new MarkdownError(result.issues)
  return result.blocks
}

const flow = (nodes: RootContent[], ctx: ParseContext): Raw[] =>
  nodes.flatMap((node) => block(node, ctx))

const text = (value: RichText) => ({ _type: "core/paragraph", attrs: { text: value } })
const html = (content: string) => ({ _type: "core/html", attrs: { content } })
const isImage = (node: PhrasingContent): node is Image | ImageReference =>
  node.type === "image" || node.type === "imageReference"

function block(node: RootContent, ctx: ParseContext): Raw[] {
  switch (node.type) {
    case "paragraph": {
      const visible = node.children.filter(
        (child) => child.type !== "break" && !(child.type === "text" && !child.value.trim()),
      )
      if (visible.length > 0 && visible.every(isImage)) {
        return visible.flatMap((child) => (isImage(child) ? image(child, ctx) : []))
      }
      return [text(fromPhrasing(node.children, ctx))]
    }
    case "heading":
      return [
        {
          _type: "core/heading",
          attrs: { level: node.depth, text: fromPhrasing(node.children, ctx) },
        },
      ]
    case "list":
      return [list(node, ctx)]
    case "blockquote":
      return [{ _type: "core/quote", attrs: {}, children: flow(node.children, ctx) }]
    case "html":
      return [html(node.value)]
    case "code":
      return [html(`<pre><code>${escapeHtml(node.value)}</code></pre>`)]
    case "thematicBreak":
      return [html("<hr>")]
    case "definition":
      return []
    case "containerDirective":
      if (node.name === DIRECTIVE) return [payload(node, ctx)]
      return [text(fromPlainText(sourceOf(node, ctx)))]
    default:
      // shortcut: tables, footnotes and other directives stay as their source text; map them when
      // matching blocks exist.
      return [text(fromPlainText(sourceOf(node, ctx)))]
  }
}

function image(node: Image | ImageReference, ctx: ParseContext): Raw[] {
  const url = node.type === "image" ? node.url : ctx.definitions.get(node.identifier)
  // Unsafe or non-image URLs drop the image instead of failing the whole document.
  if (!url || !isSafeHref(url) || /^\s*(mailto|tel):/i.test(url)) return []
  const attrs: Raw = { url, alt: node.alt ?? "" }
  if (node.type === "image" && node.title) attrs.title = node.title
  return [{ _type: "core/image", attrs }]
}

function list(node: List, ctx: ParseContext): Raw {
  const attrs: Raw = { ordered: node.ordered === true }
  if (node.ordered && node.start != null && node.start !== 1) attrs.start = node.start
  return { _type: "core/list", attrs, children: node.children.map((item) => listItem(item, ctx)) }
}

function listItem(item: ListItem, ctx: ParseContext): Raw {
  const inline: PhrasingContent[] = []
  const children: Raw[] = []
  for (const child of item.children) {
    if (child.type === "list") {
      children.push(list(child, ctx))
      continue
    }
    if (inline.length > 0) inline.push({ type: "break" })
    if (child.type === "paragraph" || child.type === "heading") inline.push(...child.children)
    else inline.push({ type: "text", value: sourceOf(child, ctx) })
  }
  return { _type: "core/list-item", attrs: { text: fromPhrasing(inline, ctx) }, children }
}

/** `:::wa{type="…"}` + a ```json fence with attrs/style/className + the children as Markdown. */
function payload(node: ContainerDirective, ctx: ParseContext): Raw {
  let rest = node.children.filter(
    (child) => !(child.data as { directiveLabel?: boolean } | undefined)?.directiveLabel,
  )
  const first = rest[0]
  let data: Raw = {}
  if (first?.type === "code" && first.lang === "json") {
    rest = rest.slice(1)
    let parsed: unknown = null
    try {
      parsed = JSON.parse(first.value)
    } catch {}
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed))
      data = parsed as Raw
    else {
      throw new MarkdownError([{ path: "", message: "Invalid JSON in a :::wa block" }])
    }
  }
  const out: Raw = { _type: node.attributes?.type }
  for (const key of ["_version", "style", "className"]) {
    if (data[key] !== undefined) out[key] = data[key]
  }
  // Inline directive attributes (e.g. `:::wa{type="core/form" definition="x"}`) are string attrs;
  // the JSON fence's `attrs` object takes precedence.
  const inlineAttrs: Raw = {}
  for (const [key, value] of Object.entries(node.attributes ?? {})) {
    if (key === "type" || typeof value !== "string") continue
    inlineAttrs[key] = value
  }
  const jsonAttrs = data.attrs
  if (Object.keys(inlineAttrs).length > 0 || jsonAttrs !== undefined) {
    out.attrs =
      typeof jsonAttrs === "object" && jsonAttrs !== null && !Array.isArray(jsonAttrs)
        ? { ...inlineAttrs, ...(jsonAttrs as Raw) }
        : jsonAttrs !== undefined && Object.keys(inlineAttrs).length === 0
          ? jsonAttrs
          : inlineAttrs
  }
  if (rest.length > 0) out.children = flow(rest, ctx)
  return out
}
