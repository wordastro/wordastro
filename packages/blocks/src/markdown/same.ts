// Block equality that ignores regenerated keys (`_key` and link mark keys) and undefined fields.

/** Drops block `_key`s and renumbers link marks by their markDefs index. */
export function stripKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripKeys)
  if (typeof value !== "object" || value === null) return value
  const obj = value as Record<string, unknown>
  if (Array.isArray(obj.spans) && Array.isArray(obj.markDefs)) {
    const defs = obj.markDefs as { _key: string }[]
    const ids = new Map(defs.map((def, i) => [`link:${def._key}`, `link:#${i}`]))
    return {
      ...obj,
      spans: (obj.spans as { marks?: string[] }[]).map((span) => ({
        ...span,
        marks: (span.marks ?? []).map((mark) => ids.get(mark) ?? mark),
      })),
      markDefs: defs.map((def, i) => ({ ...def, _key: `#${i}` })),
    }
  }
  return Object.fromEntries(
    Object.entries(obj)
      .filter(([key]) => key !== "_key")
      .map(([key, item]) => [key, stripKeys(item)]),
  )
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const keys = (obj: object) =>
    Object.entries(obj)
      .filter(([, item]) => item !== undefined)
      .map(([key]) => key)
  const left = keys(a)
  return (
    left.length === keys(b).length &&
    left.every((key) =>
      deepEqual((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]),
    )
  )
}

export const sameBlocks = (a: unknown, b: unknown) => deepEqual(stripKeys(a), stripKeys(b))
