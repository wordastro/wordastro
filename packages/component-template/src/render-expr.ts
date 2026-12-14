// Expression interpreter. Only own data is reachable: no prototype lookups, no calls.
import type { Expr, TemplateNode } from "./schema.ts"

/** Already-escaped HTML produced by markup inside an expression. */
export class Html {
  readonly html: string
  constructor(html: string) {
    this.html = html
  }
  toString() {
    return this.html
  }
}

export type Scope = Map<string, unknown>

export interface EvalContext {
  /** Remaining `.map` iterations for this render. */
  budget: { left: number }
  renderNodes: (nodes: TemplateNode[], scope: Scope) => string
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

function member(obj: unknown, key: unknown): unknown {
  if (Array.isArray(obj) || typeof obj === "string") {
    if (key === "length") return obj.length
    return typeof key === "number" && Number.isInteger(key) ? obj[key] : undefined
  }
  if (isPlainObject(obj) && (typeof key === "string" || typeof key === "number")) {
    return Object.hasOwn(obj, key) ? obj[key] : undefined
  }
  return undefined
}

/** Arithmetic only on primitives, so no user `toString`/`valueOf` can run. */
const primitive = (v: unknown): unknown => {
  if (v instanceof Html) return v.html
  if (Array.isArray(v)) return v.map((item) => String(primitive(item) ?? "")).join(",")
  return v !== null && typeof v === "object" ? "[object Object]" : v
}

function binary(op: string, a: unknown, b: unknown): unknown {
  // Strict equality compares identity, so `tag === tags[0]` works on objects.
  if (op === "===") return a === b
  if (op === "!==") return a !== b
  const l = primitive(a) as never
  const r = primitive(b) as never
  switch (op) {
    case "==":
      // biome-ignore lint/suspicious/noDoubleEquals: mirrors the template's own operator
      return l == r
    case "!=":
      // biome-ignore lint/suspicious/noDoubleEquals: mirrors the template's own operator
      return l != r
    case "<":
      return l < r
    case "<=":
      return l <= r
    case ">":
      return l > r
    case ">=":
      return l >= r
    default:
      return (l as string) + (r as string)
  }
}

export function evaluate(expr: Expr, scope: Scope, ctx: EvalContext): unknown {
  switch (expr.t) {
    case "lit":
      return expr.v
    case "var":
      return scope.get(expr.name)
    case "get":
      return member(evaluate(expr.obj, scope, ctx), evaluate(expr.key, scope, ctx))
    case "cond":
      return evaluate(expr.test, scope, ctx)
        ? evaluate(expr.yes, scope, ctx)
        : evaluate(expr.no, scope, ctx)
    case "logic": {
      const left = evaluate(expr.left, scope, ctx)
      if (expr.op === "&&") return left ? evaluate(expr.right, scope, ctx) : left
      if (expr.op === "||") return left ? left : evaluate(expr.right, scope, ctx)
      return left ?? evaluate(expr.right, scope, ctx)
    }
    case "not":
      return !evaluate(expr.arg, scope, ctx)
    case "bin":
      return binary(expr.op, evaluate(expr.left, scope, ctx), evaluate(expr.right, scope, ctx))
    case "tpl":
      return expr.quasis.reduce((out, quasi, i) => {
        const value = i < expr.exprs.length ? evaluate(expr.exprs[i] as Expr, scope, ctx) : ""
        return out + quasi + String(primitive(value))
      }, "")
    case "arr":
      return expr.items.map((item) => evaluate(item, scope, ctx))
    case "obj": {
      const out: Record<string, unknown> = Object.create(null)
      for (const [key, value] of expr.props) out[key] = evaluate(value, scope, ctx)
      return out
    }
    case "map": {
      const list = evaluate(expr.list, scope, ctx)
      if (!Array.isArray(list)) return []
      const out: unknown[] = []
      const [item, index] = expr.params
      for (let i = 0; i < list.length && ctx.budget.left > 0; i++, ctx.budget.left--) {
        const inner = new Map(scope)
        if (item) inner.set(item, list[i])
        if (index) inner.set(index, i)
        out.push(evaluate(expr.body, inner, ctx))
      }
      return out
    }
    case "jsx":
      return new Html(ctx.renderNodes(expr.nodes, scope))
  }
}
