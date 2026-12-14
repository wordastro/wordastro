// Inspector controls generated from a block's attrs schema (docs/07 §4.6) and style object edits.
import type { BlockDefinition, StyleValue } from "@wa/blocks"

export type Field =
  | { key: string; kind: "select"; options: string[]; optional: boolean }
  | { key: string; kind: "boolean" }
  | { key: string; kind: "number" }
  | { key: string; kind: "text" }

interface Def {
  type: string
  innerType?: Schema
  entries?: Record<string, string>
  shape?: Record<string, Schema>
}
interface Schema {
  _zod: { def: Def }
}

/** One control per primitive attr (enum, boolean, number, string); rich text and objects are edited in the block. */
export function fieldsOf(definition: BlockDefinition, skip: string[] = []): Field[] {
  const shape = (definition.attrs as unknown as Schema)._zod.def.shape ?? {}
  const fields: Field[] = []
  for (const [key, schema] of Object.entries(shape)) {
    if (skip.includes(key)) continue
    let def = schema._zod.def
    let optional = false
    while (def.innerType && ["optional", "default", "nullable"].includes(def.type)) {
      if (def.type === "optional") optional = true
      def = def.innerType._zod.def
    }
    if (def.type === "enum" && def.entries) {
      fields.push({ key, kind: "select", options: Object.values(def.entries), optional })
    } else if (def.type === "boolean") fields.push({ key, kind: "boolean" })
    else if (def.type === "number") fields.push({ key, kind: "number" })
    else if (def.type === "string") fields.push({ key, kind: "text" })
  }
  return fields
}

export type Style = Record<string, StyleValue>

/** Device previews map to Tailwind breakpoints: mobile is base, tablet md, desktop lg. */
export type Device = "desktop" | "tablet" | "mobile"
export type Variant = "base" | "sm" | "md" | "lg" | "xl"
export const DEVICE_VARIANT: Record<Device, Variant> = {
  mobile: "base",
  tablet: "md",
  desktop: "lg",
}

const fallbacks: Record<Variant, Variant[]> = {
  base: ["base"],
  sm: ["sm", "base"],
  md: ["md", "base"],
  lg: ["lg", "md", "base"],
  xl: ["xl", "lg", "md", "base"],
}

const valueAt = (style: Style | undefined, path: string[]): StyleValue | undefined => {
  let value: StyleValue | undefined = style
  for (const part of path) value = typeof value === "object" ? value[part] : undefined
  return value
}

/** The explicit value for `variant` (default base), independent of inherited breakpoints. */
export const styleAt = (
  style: Style | undefined,
  path: string[],
  variant: Variant = "base",
): string => {
  const value = valueAt(style, path)
  if (typeof value === "string") return variant === "base" ? value : ""
  if (typeof value === "object" && value !== null) {
    const found = value[variant]
    return typeof found === "string" ? found : ""
  }
  return ""
}

/** The value a device computes from mobile-first breakpoints, used as the input placeholder. */
export const inheritedAt = (
  style: Style | undefined,
  path: string[],
  variant: Variant = "base",
): string => {
  const value = valueAt(style, path)
  if (typeof value === "string") return value
  if (typeof value === "object" && value !== null) {
    for (const key of fallbacks[variant]) {
      const found = value[key]
      if (typeof found === "string") return found
    }
  }
  return ""
}

const setLeaf = (
  current: StyleValue | undefined,
  variant: Variant,
  value: string,
): StyleValue | undefined => {
  if (variant === "base") {
    if (typeof current === "object" && current !== null) {
      const next = { ...current }
      if (value) next.base = value
      else delete next.base
      return Object.keys(next).length ? next : undefined
    }
    return value || undefined
  }
  const next: Record<string, StyleValue> =
    typeof current === "string"
      ? { base: current }
      : typeof current === "object" && current !== null
        ? { ...current }
        : {}
  if (value) next[variant] = value
  else delete next[variant]
  return Object.keys(next).length ? next : undefined
}

/** Sets `path` to `value` for `variant`; an empty value removes it and objects left empty. */
export function setStyleAt(
  style: Style | undefined,
  path: string[],
  value: string,
  variant: Variant = "base",
): Style {
  const [head, ...rest] = path
  const out: Style = { ...style }
  if (!head) return out
  if (rest.length === 0) {
    const next = setLeaf(out[head], variant, value)
    if (next === undefined) delete out[head]
    else out[head] = next
    return out
  }
  const inner = out[head]
  const next = setStyleAt(
    typeof inner === "object" && inner !== null ? (inner as Style) : undefined,
    rest,
    value,
    variant,
  )
  if (Object.keys(next).length > 0) out[head] = next
  else delete out[head]
  return out
}

/** Removes `path` across every breakpoint ("Reset all" in a panel header). */
export function clearStyleAt(style: Style | undefined, path: string[]): Style {
  const [head, ...rest] = path
  const out: Style = { ...style }
  if (!head) return out
  if (rest.length === 0) {
    delete out[head]
    return out
  }
  const inner = out[head]
  if (typeof inner !== "object" || inner === null) return out
  const next = clearStyleAt(inner as Style, rest)
  if (Object.keys(next).length > 0) out[head] = next
  else delete out[head]
  return out
}
