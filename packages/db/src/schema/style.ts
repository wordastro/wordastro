import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core"

export const styleRegistry = sqliteTable("style_registry", {
  candidate: text("candidate").primaryKey(),
  firstSeen: integer("first_seen").notNull(),
  refCount: integer("ref_count").notNull().default(0),
})

export type StyleRegistryRow = typeof styleRegistry.$inferSelect
export type NewStyleRegistryRow = typeof styleRegistry.$inferInsert
