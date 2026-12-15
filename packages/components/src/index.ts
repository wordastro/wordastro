// Component catalog helpers shared by the build-time Vite plugin and the site editor
// (docs/21 §3, §8): sidecar field overrides and merging them onto extracted Astro props.
import type { FieldDef } from "@wa/component-template"

/** Sidecar `MyComponent.fields.ts`: `defineFields({ title: { label: "…" } })`. */
export type FieldOverrides = Record<string, Partial<FieldDef>>

export interface ComponentMeta {
  name: string
  label: string
  description?: string
  /** First folder under the component root (for grouping the Components tab). */
  group?: string
  /** Project-relative path, e.g. `src/components/PromoCard.astro`. */
  path: string
  /** Absolute file path, used by the virtual module to import the component. */
  file: string
  props: FieldDef[]
  slots: string[]
}

export function defineFields<T extends FieldOverrides>(fields: T): T {
  return fields
}

/** Applies sidecar overrides by field name; sidecar-only fields are appended in order. */
export function applyFieldOverrides(fields: FieldDef[], overrides?: FieldOverrides): FieldDef[] {
  if (!overrides) return fields
  const seen = new Set<string>()
  const merged = fields.map((field) => {
    const patch = overrides[field.name]
    seen.add(field.name)
    return patch ? { ...field, ...patch, name: field.name } : field
  })
  for (const [name, patch] of Object.entries(overrides)) {
    if (seen.has(name)) continue
    merged.push({ name, type: "string", required: false, ...patch })
  }
  return merged
}
