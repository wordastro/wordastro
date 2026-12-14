// Style object → Tailwind class compiler (docs/08 §3). Token values become plain classes (`p-4`),
// free values are validated (§6) and become arbitrary values (`p-[13px]`).
import { extendTailwindMerge } from "tailwind-merge"
import { COLOR_TOKENS, FONT_SIZE_TOKENS, RULES, type StyleRule } from "./rules"
import { isSafeValue, type ValidateOptions } from "./validate"

export type Value = string
export type Variant = "sm" | "md" | "lg" | "xl" | "hover" | "focus" | "active" | "dark"
/** A value, or a value per breakpoint/state. Objects may nest (`{ md: { hover: "accent-1" } }`). */
export type VariantValue = Value | ({ base?: VariantValue } & { [K in Variant]?: VariantValue })
export type StyleObject = { [key: string]: VariantValue | StyleObject }

export interface StyleIssue {
  path: string
  value: unknown
  reason: "unknown-path" | "invalid-value" | "unknown-variant"
}

export const VARIANTS: ReadonlySet<string> = new Set<Variant>([
  ...(["sm", "md", "lg", "xl", "hover", "focus", "active", "dark"] as Variant[]),
])

const merge = extendTailwindMerge({
  extend: {
    theme: { color: [...COLOR_TOKENS], text: [...FONT_SIZE_TOKENS] },
    classGroups: { "font-family": [{ font: ["heading", "body", "mono"] }] },
  },
})

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v)

/** Class for one value, or null when it is neither a token nor a safe free value. */
export function ruleClass(
  rule: StyleRule,
  raw: string,
  options: ValidateOptions = {},
): string | null {
  const join = (prefix: string, suffix: string) => (prefix ? `${prefix}-${suffix}` : suffix)
  // "[3vw]" forces a free value even when a token with the same text exists.
  const forced = raw.startsWith("[") && raw.endsWith("]")
  const value = forced ? raw.slice(1, -1) : raw.trim()
  if (!forced) {
    if (rule.bare !== undefined && value === rule.bare) return rule.prefix
    if (rule.tokens.includes(value)) return join(rule.prefix, value)
    if (rule.negative && value.startsWith("-") && rule.tokens.includes(value.slice(1))) {
      return `-${join(rule.prefix, value.slice(1))}`
    }
  }
  if (!rule.free || !isSafeValue(value, rule.free, options)) return null
  const css = rule.free === "url" ? `url(${value})` : value.replace(/\s+/g, "_")
  const hint = rule.hint && value.includes("(") ? `${rule.hint}:` : ""
  return `${rule.freePrefix ?? rule.prefix}-[${hint}${css}]`
}

/** Compiles a style object into classes and reports dropped entries. */
export function compileStyle(
  style: StyleObject,
  options: ValidateOptions = {},
): { className: string; issues: StyleIssue[] } {
  const classes: string[] = []
  const issues: StyleIssue[] = []

  const emit = (rule: StyleRule, path: string, value: unknown, variants: string[]) => {
    if (typeof value === "string") {
      const cls = ruleClass(rule, value, options)
      if (cls) classes.push([...variants, cls].join(":"))
      else issues.push({ path, value, reason: "invalid-value" })
      return
    }
    if (!isObject(value)) return issues.push({ path, value, reason: "invalid-value" })
    for (const [key, inner] of Object.entries(value)) {
      if (key === "base") emit(rule, path, inner, variants)
      else if (VARIANTS.has(key) && !variants.includes(key))
        emit(rule, path, inner, [...variants, key])
      else issues.push({ path: `${path}.${key}`, value: inner, reason: "unknown-variant" })
    }
  }

  const walk = (node: Record<string, unknown>, prefix: string) => {
    for (const [key, value] of Object.entries(node)) {
      const path = prefix ? `${prefix}.${key}` : key
      const rule = RULES[path] ?? RULES[`${path}.all`]
      const hasSubPaths = isObject(value) && Object.keys(value).some((k) => RULES[`${path}.${k}`])
      if (rule && !hasSubPaths) emit(rule, path, value, [])
      else if (isObject(value)) walk(value, path)
      else issues.push({ path, value, reason: "unknown-path" })
    }
  }

  walk(style, "")
  return { className: merge(classes.join(" ")), issues }
}

/** Compiles a style object into a class string; invalid entries are dropped. */
export function toClasses(style: StyleObject, options: ValidateOptions = {}): string {
  return compileStyle(style, options).className
}

/** The part of a block node the collector reads (`@wa/blocks` BlockNode fits). */
export interface StyledNode {
  style?: Record<string, unknown> | undefined
  className?: string | undefined
  children?: StyledNode[] | undefined
}

/** Every class a block tree renders with: compiled `style` plus `className` (docs/08 §2.3). */
export function collectCandidates(nodes: readonly StyledNode[], options: ValidateOptions = {}) {
  const found = new Set<string>()
  const walk = (list: readonly StyledNode[]) => {
    for (const node of list) {
      const classes = `${node.style ? toClasses(node.style as StyleObject, options) : ""} ${node.className ?? ""}`
      for (const cls of classes.split(/\s+/)) if (cls) found.add(cls)
      if (node.children) walk(node.children)
    }
  }
  walk(nodes)
  return [...found].sort()
}
