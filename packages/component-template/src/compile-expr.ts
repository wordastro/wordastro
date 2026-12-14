// ESTree expression → template expression, limited to the docs/21 §10.1 list.
import type { AstNode, CompileContext } from "./compile-context.ts"
import { compileMarkup } from "./compile-markup.ts"
import { BINARY_OPS, type BinaryOp, type Expr, type Literal } from "./schema.ts"

const NONE: Expr = { t: "lit" }

/** Wrappers that change nothing at runtime. */
const TRANSPARENT = new Set(["ParenthesizedExpression", "ChainExpression", "TSNonNullExpression"])

/** A literal value (`1`, `-1`, `"a"`, `[…]`, `{…}`) for prop defaults; `undefined` if not literal. */
export function literalValue(node: AstNode): { value: unknown } | undefined {
  if (TRANSPARENT.has(node.type)) return literalValue(node.expression)
  if (node.type === "Literal" && !node.regex && typeof node.value !== "bigint") {
    return { value: node.value }
  }
  if (node.type === "Identifier" && node.name === "undefined") return { value: undefined }
  if (node.type === "UnaryExpression" && node.operator === "-") {
    const inner = literalValue(node.argument)
    return typeof inner?.value === "number" ? { value: -inner.value } : undefined
  }
  if (node.type === "TemplateLiteral" && node.expressions.length === 0) {
    return { value: node.quasis[0]?.value.cooked ?? "" }
  }
  if (node.type === "ArrayExpression") {
    const items = (node.elements as (AstNode | null)[]).map((e) =>
      e ? literalValue(e) : undefined,
    )
    return items.every(Boolean) ? { value: items.map((i) => i?.value) } : undefined
  }
  if (node.type === "ObjectExpression") {
    const out: Record<string, unknown> = {}
    for (const p of node.properties as AstNode[]) {
      const key = propertyKey(p)
      const value = p.type === "Property" && p.kind === "init" && !p.method && literalValue(p.value)
      if (key === undefined || !value) return undefined
      out[key] = value.value
    }
    return { value: out }
  }
  return undefined
}

function propertyKey(p: AstNode): string | undefined {
  if (p.type !== "Property" || p.computed) return undefined
  if (p.key.type === "Identifier") return p.key.name
  return p.key.type === "Literal" ? String(p.key.value) : undefined
}

function mapCall(node: AstNode, ctx: CompileContext, locals: Set<string>): Expr {
  const callee = node.callee
  const fn = node.arguments[0]
  const isMap =
    callee.type === "MemberExpression" &&
    !callee.computed &&
    callee.property.name === "map" &&
    node.arguments.length === 1 &&
    fn?.type === "ArrowFunctionExpression" &&
    !fn.async &&
    fn.params.length <= 2 &&
    fn.params.every((p: AstNode) => p.type === "Identifier")
  if (!isMap) {
    ctx.fail(node, "Function calls are not allowed; only `.map((item, index) => …)`")
    return NONE
  }
  let body: AstNode | undefined = fn.body
  if (body?.type === "BlockStatement") {
    const only = body.body.length === 1 ? body.body[0] : undefined
    body = only?.type === "ReturnStatement" && only.argument ? only.argument : undefined
    if (!body) {
      ctx.fail(fn, "A `.map` callback may only return a value")
      return NONE
    }
  }
  const params = fn.params.map((p: AstNode) => p.name as string)
  const inner = new Set([...locals, ...params])
  return {
    t: "map",
    list: compileExpr(callee.object, ctx, locals),
    params,
    body: compileExpr(body as AstNode, ctx, inner),
  }
}

/** Compiles one expression; unsupported syntax is recorded as an error and becomes `undefined`. */
export function compileExpr(node: AstNode, ctx: CompileContext, locals: Set<string>): Expr {
  const recurse = (n: AstNode) => compileExpr(n, ctx, locals)
  if (TRANSPARENT.has(node.type)) return recurse(node.expression)
  if (node.type === "Literal" || node.type === "UnaryExpression") {
    const literal = literalValue(node)
    if (literal) return { t: "lit", v: literal.value as Literal }
  }
  switch (node.type) {
    case "Identifier":
      if (node.name === "undefined") return NONE
      if (locals.has(node.name)) return { t: "var", name: node.name }
      ctx.fail(node, `Unknown name \`${node.name}\`; only props and .map parameters are in scope`)
      return NONE
    case "MemberExpression":
      return {
        t: "get",
        obj: recurse(node.object),
        key: node.computed ? recurse(node.property) : { t: "lit", v: node.property.name },
      }
    case "ConditionalExpression":
      return {
        t: "cond",
        test: recurse(node.test),
        yes: recurse(node.consequent),
        no: recurse(node.alternate),
      }
    case "LogicalExpression":
      return { t: "logic", op: node.operator, left: recurse(node.left), right: recurse(node.right) }
    case "UnaryExpression":
      if (node.operator === "!") return { t: "not", arg: recurse(node.argument) }
      break
    case "BinaryExpression":
      if ((BINARY_OPS as readonly string[]).includes(node.operator)) {
        const op = node.operator as BinaryOp
        return { t: "bin", op, left: recurse(node.left), right: recurse(node.right) }
      }
      break
    case "TemplateLiteral":
      return {
        t: "tpl",
        quasis: node.quasis.map((q: AstNode) => q.value.cooked ?? ""),
        exprs: node.expressions.map(recurse),
      }
    case "ArrayExpression":
      if (node.elements.every((e: AstNode | null) => e && e.type !== "SpreadElement")) {
        return { t: "arr", items: node.elements.map(recurse) }
      }
      break
    case "ObjectExpression": {
      const props: [string, Expr][] = []
      for (const p of node.properties as AstNode[]) {
        const key = propertyKey(p)
        if (key === undefined || p.kind !== "init" || p.method) {
          ctx.fail(p, "Only plain `key: value` object properties are allowed")
        } else props.push([key, recurse(p.value)])
      }
      return { t: "obj", props }
    }
    case "CallExpression":
      return mapCall(node, ctx, locals)
    case "JSXElement":
    case "JSXFragment":
      return { t: "jsx", nodes: compileMarkup([node], ctx, locals) }
  }
  ctx.fail(node, `\`${node.type}\` is not allowed in a template expression`)
  return NONE
}
