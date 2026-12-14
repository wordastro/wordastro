// Template interpreter (docs/21 §10.2 step 4): document + props → HTML. Runtime-safe: no Node APIs,
// no compiler, no code execution. Validate untrusted documents with `parseTemplateDocument` first.
import { escapeHtml, escapeStaticText, isAllowedAttrName, isAllowedAttrValue } from "./escape.ts"
import { type EvalContext, evaluate, Html, type Scope } from "./render-expr.ts"
import type { Attr, TemplateDocument, TemplateNode } from "./schema.ts"

/** Renders a nested component (`core/*`, `theme/*`, `site/*`) to HTML. */
export type ComponentRenderer = (
  props: Record<string, unknown>,
  slots: Record<string, string>,
) => string
export type ResolveComponent = (name: string) => ComponentRenderer | undefined

/** Total `.map` iterations per top-level render, nested components included. */
export const MAX_ITERATIONS = 10_000
/** Nested `renderTemplate` calls (a component that renders itself stops here). */
export const MAX_NESTING = 16

const VOID = new Set("area base br col embed hr img input link meta source track wbr".split(" "))

let nesting = 0
let budget = { left: MAX_ITERATIONS }

interface RenderContext extends EvalContext {
  slots: Record<string, string>
  resolve?: ResolveComponent
}

function renderValue(value: unknown): string {
  if (value instanceof Html) return value.html
  if (Array.isArray(value)) return value.map(renderValue).join("")
  if (value === undefined || value === null || value === false || value === "") return ""
  return escapeHtml(typeof value === "object" ? "[object Object]" : String(value))
}

/** `class:list` semantics: strings, arrays and `{ name: condition }` objects. */
function classList(value: unknown, out: string[]): void {
  if (typeof value === "string") out.push(...value.split(/\s+/).filter(Boolean))
  else if (Array.isArray(value)) for (const item of value) classList(item, out)
  else if (value && typeof value === "object" && !(value instanceof Html)) {
    for (const [key, on] of Object.entries(value)) if (on) out.push(key)
  }
}

/** Attribute values for elements, or `undefined` to omit the attribute. */
function attrValues(attrs: Attr[], scope: Scope, ctx: RenderContext) {
  const values = new Map<string, unknown>()
  const classes: string[] = []
  for (const { n, v } of attrs) {
    const value = v === null ? true : evaluate(v, scope, ctx)
    if (n === "class:list" || n === "class") {
      classList(value, classes)
      if (!values.has("class")) values.set("class", undefined) // keeps the attribute's position
    } else values.set(n, value)
  }
  if (classes.length) values.set("class", [...new Set(classes)].join(" "))
  return values
}

function renderAttrs(attrs: Attr[], scope: Scope, ctx: RenderContext): string {
  let out = ""
  for (const [name, value] of attrValues(attrs, scope, ctx)) {
    if (!isAllowedAttrName(name) || value === undefined || value === null || value === false) {
      continue
    }
    if (value === true) {
      out += ` ${name}`
      continue
    }
    const text = renderValue(value instanceof Html ? value.html : value)
    if (isAllowedAttrValue(name, text)) out += ` ${name}="${text}"`
  }
  return out
}

function componentProps(attrs: Attr[], scope: Scope, ctx: RenderContext) {
  const props: Record<string, unknown> = {}
  for (const { n, v } of attrs) props[n] = v === null ? true : evaluate(v, scope, ctx)
  return props
}

function renderComponent(node: TemplateNode & { t: "comp" }, scope: Scope, ctx: RenderContext) {
  const render = ctx.resolve?.(node.name)
  if (!render) return ""
  const slots: Record<string, string> = {}
  const rest: TemplateNode[] = []
  for (const child of node.children) {
    if (child.t === "frag" && child.slot) {
      slots[child.slot] = (slots[child.slot] ?? "") + renderNodes(child.children, scope, ctx)
    } else rest.push(child)
  }
  const main = renderNodes(rest, scope, ctx)
  if (main.trim()) slots.default = main
  return render(componentProps(node.attrs, scope, ctx), slots)
}

function renderNode(node: TemplateNode, scope: Scope, ctx: RenderContext): string {
  switch (node.t) {
    case "text":
      return escapeStaticText(node.v)
    case "expr":
      return renderValue(evaluate(node.e, scope, ctx))
    case "el": {
      const open = `<${node.tag}${renderAttrs(node.attrs, scope, ctx)}>`
      if (VOID.has(node.tag)) return open
      return `${open}${renderNodes(node.children, scope, ctx)}</${node.tag}>`
    }
    case "comp":
      return renderComponent(node, scope, ctx)
    case "frag":
      return renderNodes(node.children, scope, ctx)
    case "slot":
      return Object.hasOwn(ctx.slots, node.name)
        ? (ctx.slots[node.name] ?? "")
        : renderNodes(node.fallback, scope, ctx)
    case "island": {
      // shortcut: no SSR HTML for islands (docs/21 §10.1); the client script fills the placeholder.
      const props = JSON.stringify(componentProps(node.attrs, scope, ctx))
      return `<wa-island component="${escapeHtml(node.name)}" client="${node.client}" props="${escapeHtml(props)}"></wa-island>`
    }
    case "script":
      // Scripts are uploaded as assets (docs/21 §10.1) and added by the page, not inline.
      return ""
  }
}

function renderNodes(nodes: TemplateNode[], scope: Scope, ctx: RenderContext): string {
  let out = ""
  for (const node of nodes) out += renderNode(node, scope, ctx)
  return out
}

/**
 * Renders a validated template document. `slots` holds trusted, already-rendered HTML; `resolve`
 * supplies nested components, and an unknown one renders as empty.
 */
export function renderTemplate(
  doc: TemplateDocument,
  props: Record<string, unknown>,
  slots: Record<string, string> = {},
  resolve?: ResolveComponent,
): string {
  if (nesting >= MAX_NESTING) return ""
  if (nesting === 0) budget = { left: MAX_ITERATIONS }
  nesting++
  try {
    const scope: Scope = new Map()
    for (const b of doc.bindings) {
      const given = Object.hasOwn(props, b.prop) ? props[b.prop] : undefined
      scope.set(b.local, given === undefined ? b.default : given)
    }
    const ctx: RenderContext = {
      budget,
      slots,
      resolve,
      renderNodes: (nodes, inner) => renderNodes(nodes, inner, ctx),
    }
    return renderNodes(doc.body, scope, ctx)
  } finally {
    nesting--
  }
}
