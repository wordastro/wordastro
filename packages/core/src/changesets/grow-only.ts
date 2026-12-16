import type { DefinitionBody } from "../definitions/schema.ts"
import { ServiceError } from "../services/context.ts"

/** Compares the new definition with the active one; removals need `hidden: true`. */
export function growOnlyDiff(
  active: DefinitionBody | null,
  next: DefinitionBody,
): { added: string[]; hidden: string[] } {
  const added: string[] = []
  const hidden: string[] = []
  const removed: string[] = []
  for (const [name, collection] of Object.entries(next.collections)) {
    if (collection.hidden) hidden.push(name)
    for (const field of collection.fields) {
      if (field.hidden) hidden.push(`${name}.${field.name}`)
    }
  }
  if (active) {
    for (const [collectionName, activeCollection] of Object.entries(active.collections)) {
      const nextCollection = next.collections[collectionName]
      if (!nextCollection) {
        removed.push(collectionName)
        continue
      }
      if (nextCollection.hidden) continue
      const nextFields = new Set(nextCollection.fields.map((field) => field.name))
      for (const field of activeCollection.fields) {
        if (!nextFields.has(field.name)) removed.push(`${collectionName}.${field.name}`)
      }
    }
    for (const [collectionName, collection] of Object.entries(next.collections)) {
      const before = active.collections[collectionName]
      if (!before) {
        added.push(collectionName)
        for (const field of collection.fields) added.push(`${collectionName}.${field.name}`)
        continue
      }
      const beforeFields = new Set(before.fields.map((field) => field.name))
      for (const field of collection.fields) {
        if (!beforeFields.has(field.name)) added.push(`${collectionName}.${field.name}`)
      }
    }
  }
  if (removed.length > 0) {
    throw new ServiceError(
      422,
      "SCHEMA_SHRINK",
      `Removing collections or fields needs hidden: true (${removed.join(", ")})`,
    )
  }
  return { added, hidden }
}
