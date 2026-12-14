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

export const styleAt = (style: Style | undefined, path: string[]): string => {
  let value: StyleValue | undefined = style
  for (const part of path) value = typeof value === "object" ? value[part] : undefined
  return typeof value === "string" ? value : ""
}

/** Sets `path` to `value`; an empty value removes it and any objects left empty. */
export function setStyleAt(style: Style | undefined, path: string[], value: string): Style {
  const [head, ...rest] = path
  const out: Style = { ...style }
  if (!head) return out
  if (rest.length === 0) {
    if (value) out[head] = value
    else delete out[head]
    return out
  }
  const inner = out[head]
  const next = setStyleAt(typeof inner === "object" ? inner : undefined, rest, value)
  if (Object.keys(next).length > 0) out[head] = next
  else delete out[head]
  return out
}
