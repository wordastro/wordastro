// Theme helper for custom field values (docs/11 custom fields §13): entries store values flat on
// `data` today; a future loader may nest them under `data.fields`, so both shapes are accepted.
import type { WaEntry } from "./entry.ts"

export interface GetFieldOptions {
  /** Reserved for return-format conversion; stored values are already typed today. */
  format?: "value" | "raw"
}

function fieldSource(entry: Pick<WaEntry, "data"> | null | undefined): Record<string, unknown> {
  const data = entry?.data as Record<string, unknown> | undefined
  if (!data) return {}
  const nested = data.fields
  return nested && typeof nested === "object" && !Array.isArray(nested)
    ? { ...data, ...(nested as Record<string, unknown>) }
    : data
}

/** Reads one custom field value from an entry (`undefined` when absent). */
export function getField<T = unknown>(
  entry: Pick<WaEntry, "data"> | null | undefined,
  name: string,
  _options: GetFieldOptions = {},
): T | undefined {
  return fieldSource(entry)[name] as T | undefined
}

/** Returns a copy of all field values merged with an entry's system data. */
export function getFields(
  entry: Pick<WaEntry, "data"> | null | undefined,
): Record<string, unknown> {
  return { ...fieldSource(entry) }
}

/** Maps a colorPicker value to a Tailwind utility (`#hex` becomes an arbitrary value). */
export function colorClass(value: string, kind: "bg" | "text" | "border" = "bg"): string {
  const color = value.trim()
  if (!color) return ""
  if (/^[a-z][a-z0-9-]*$/i.test(color)) return `${kind}-${color}`
  if (/^#[0-9a-fA-F]{3,8}$/.test(color)) return `${kind}-[${color}]`
  return ""
}
