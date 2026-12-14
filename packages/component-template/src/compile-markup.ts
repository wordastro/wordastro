// Astro markup (JSX-like ESTree) → template nodes.
import { type AstNode, type CompileContext, decodeEntities } from "./compile-context.ts"
import { compileExpr } from "./compile-expr.ts"
import type { Attr, TemplateNode } from "./schema.ts"

const CLIENT = new Set(["load", "idle", "visible"])

function attrName(attr: AstNode): string {
  const n = attr.name
  return n.type === "JSXNamespacedName" ? `${n.namespace.name}:${n.name.name}` : n.name
}

/** Static string value of an attribute (`slot="x"`, `name="x"`), if it has one. */
function staticValue(attr: AstNode | undefined): string | undefined {
  return attr?.value?.type === "Literal" ? decodeEntities(String(attr.value.value)) : undefined
}

function compileAttrs(attrs: AstNode[], ctx: CompileContext, locals: Set<string>): Attr[] {
  const out: Attr[] = []
  for (const attr of attrs) {
    if (attr.type !== "JSXAttribute") {
      ctx.fail(attr, "Spread attributes are not allowed")
      continue
    }
    const n = attrName(attr)
    const lower = n.toLowerCase()
    if (lower === "set:html" || lower === "set:text") {
      ctx.fail(attr, `\`${n}\` is not allowed; render text with {expression}`)
      continue
    }
    if (lower.startsWith("on")) {
      ctx.fail(attr, `Event handler \`${n}\` is not allowed; use a <script>`)
      continue
    }
    if (n.includes(":") && n !== "class:list" && !n.startsWith("client:")) {
      ctx.fail(attr, `Directive \`${n}\` is not allowed`)
      continue
    }
    const v = attr.value
    if (!v) out.push({ n, v: null })
    else if (v.type === "Literal")
      out.push({ n, v: { t: "lit", v: decodeEntities(String(v.value)) } })
    else if (v.type === "JSXExpressionContainer" && v.expression.type !== "JSXEmptyExpression") {
      out.push({ n, v: compileExpr(v.expression, ctx, locals) })
    } else ctx.fail(v, `Unsupported value for \`${n}\``)
  }
  return out
}

function compileScript(node: AstNode, ctx: CompileContext): TemplateNode {
  const src = staticValue(
    node.openingElement.attributes.find((a: AstNode) => a.name?.name === "src"),
  )
  const end = node.closingElement?.start ?? node.end
  const code = ctx.source.slice(node.openingElement.end, end)
  ctx.assets.push(src ? { kind: "script", src } : { kind: "script", code })
  return { t: "script", asset: ctx.assets.length - 1 }
}

function compileComponent(
  node: AstNode,
  tag: string,
  attrs: Attr[],
  ctx: CompileContext,
  locals: Set<string>,
): TemplateNode[] {
  const ref = ctx.imports.get(tag)
  if (!ref) {
    ctx.fail(node, `Unknown component <${tag}>; import it from a .astro or .svelte file`)
    return []
  }
  const client = attrs.find((a) => a.n.startsWith("client:"))
  if (ref.svelte) {
    const mode = client?.n.slice("client:".length) ?? ""
    if (!CLIENT.has(mode)) {
      ctx.fail(node, `Svelte component <${tag}> needs client:load, client:idle or client:visible`)
      return []
    }
    if (node.children.length) ctx.fail(node, `Island <${tag}> cannot have children`)
    ctx.assets.push({ kind: "island", name: ref.name, specifier: ref.specifier })
    const props = attrs.filter((a) => a !== client)
    return [{ t: "island", name: ref.name, client: mode as "load", attrs: props }]
  }
  if (client) {
    ctx.fail(node, `Only Svelte components can be islands; remove \`${client.n}\``)
    return []
  }
  const children = node.children.flatMap((child: AstNode) => {
    const slot = child.type === "JSXElement" && staticValue(slotAttr(child))
    if (!slot || child.openingElement.name.name === "Fragment") {
      return compileMarkup([child], ctx, locals)
    }
    // `<p slot="x">` goes to the named slot without its `slot` attribute, as in Astro.
    const inner = { ...child, openingElement: { ...child.openingElement } }
    inner.openingElement.attributes = child.openingElement.attributes.filter(
      (a: AstNode) => a !== slotAttr(child),
    )
    return [{ t: "frag" as const, slot, children: compileMarkup([inner], ctx, locals) }]
  })
  return [{ t: "comp", name: ref.name, attrs, children }]
}

const slotAttr = (el: AstNode): AstNode | undefined =>
  el.openingElement.attributes.find(
    (a: AstNode) => a.type === "JSXAttribute" && a.name.name === "slot",
  )

function compileElement(node: AstNode, ctx: CompileContext, locals: Set<string>): TemplateNode[] {
  const nameNode = node.openingElement.name
  if (nameNode.type !== "JSXIdentifier") {
    ctx.fail(node, "Member and namespaced tag names are not allowed")
    return []
  }
  const tag: string = nameNode.name
  if (tag === "style") {
    ctx.fail(node, "<style> is not allowed; style with Tailwind classes")
    return []
  }
  if (tag === "script") return [compileScript(node, ctx)]
  const children = () => compileMarkup(node.children, ctx, locals)
  if (tag === "slot") {
    const nameAttr = node.openingElement.attributes.find((a: AstNode) => a.name?.name === "name")
    const name = staticValue(nameAttr)
    if (nameAttr && !name) ctx.fail(nameAttr, "A slot name must be a plain string")
    ctx.slots.add(name ?? "default")
    return [{ t: "slot", name: name ?? "default", fallback: children() }]
  }
  const attrs = compileAttrs(node.openingElement.attributes, ctx, locals)
  if (tag === "Fragment") {
    const slot = staticValue(slotAttr(node))
    return [{ t: "frag", ...(slot ? { slot } : {}), children: children() }]
  }
  if (/^[A-Z]/.test(tag) || ctx.imports.has(tag)) {
    return compileComponent(node, tag, attrs, ctx, locals)
  }
  if (!/^[a-z][a-z0-9-]*$/.test(tag)) {
    ctx.fail(node, `Invalid tag name <${tag}>`)
    return []
  }
  if (attrs.some((a) => a.n.startsWith("client:")))
    ctx.fail(node, "client:* is only for components")
  return [{ t: "el", tag, attrs, children: children() }]
}

/** Compiles a list of markup children; errors are collected on `ctx`. */
export function compileMarkup(nodes: AstNode[], ctx: CompileContext, locals: Set<string>) {
  const out: TemplateNode[] = []
  for (const node of nodes) {
    switch (node.type) {
      case "JSXText":
        if (node.value) out.push({ t: "text", v: node.value })
        break
      case "JSXExpressionContainer":
        if (node.expression.type !== "JSXEmptyExpression") {
          out.push({ t: "expr", e: compileExpr(node.expression, ctx, locals) })
        }
        break
      case "JSXFragment":
        out.push({ t: "frag", children: compileMarkup(node.children, ctx, locals) })
        break
      case "JSXElement":
        out.push(...compileElement(node, ctx, locals))
        break
      case "AstroComment":
        break
      default:
        ctx.fail(node, `\`${node.type}\` is not allowed in a template`)
    }
  }
  return out
}
