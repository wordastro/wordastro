import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core"
import { jsonText } from "./shared.ts"

export const options = sqliteTable("options", {
  key: text("key").primaryKey(),
  value: jsonText<unknown>("value"),
  autoload: integer("autoload", { mode: "boolean" }).notNull().default(true),
})

export type Option = typeof options.$inferSelect
export type NewOption = typeof options.$inferInsert
