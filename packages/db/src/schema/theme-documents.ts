import { primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core"
import { jsonText, timestamps } from "./shared.ts"

export const themeDocumentRevisions = sqliteTable("theme_document_revisions", {
  id: text("id").primaryKey(),
  documentKind: text("document_kind").notNull(),
  documentId: text("document_id").notNull(),
  kind: text("kind").notNull(),
  content: jsonText<unknown>("content"),
  authorId: text("author_id"),
  ...timestamps(),
})

export const editLocks = sqliteTable(
  "edit_locks",
  {
    entryId: text("entry_id").notNull(),
    locale: text("locale").notNull(),
    userId: text("user_id").notNull(),
    expiresAt: text("expires_at").notNull(),
    ...timestamps(),
  },
  (table) => [primaryKey({ columns: [table.entryId, table.locale] })],
)

export type ThemeDocumentRevision = typeof themeDocumentRevisions.$inferSelect
export type NewThemeDocumentRevision = typeof themeDocumentRevisions.$inferInsert
export type EditLock = typeof editLocks.$inferSelect
export type NewEditLock = typeof editLocks.$inferInsert
