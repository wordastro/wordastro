import { text } from "drizzle-orm/sqlite-core"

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
