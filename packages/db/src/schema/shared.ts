import { customType, text } from "drizzle-orm/sqlite-core"

/** Every table carries ISO-8601 text timestamps (docs/03 §1). */
export function timestamps() {
  return {
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  }
}

/** JSON column helper; SQLite stores the serialized value as text. */
export function jsonText<T>(name: string) {
  return text(name, { mode: "json" }).$type<T>()
}

/**
 * Date column stored as ISO-8601 text. Better Auth reads and writes `Date`
 * objects; this keeps its tables on the same text timestamp convention.
 */
export const isoDate = customType<{ data: Date; driverData: string }>({
  dataType: () => "text",
  toDriver: (value) => (value instanceof Date ? value : new Date(value)).toISOString(),
  fromDriver: (value) => new Date(value),
})
