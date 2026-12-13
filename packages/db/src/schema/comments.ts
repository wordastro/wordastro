import { type AnySQLiteColumn, index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core"
import { entries } from "./entries.ts"
import { jsonText, timestamps } from "./shared.ts"

export const comments = sqliteTable(
  "comments",
  {
    id: text("id").primaryKey(),
    entryId: text("entry_id")
      .notNull()
      .references(() => entries.id, { onDelete: "cascade" }),
    parentId: text("parent_id").references((): AnySQLiteColumn => comments.id, {
      onDelete: "cascade",
    }),
    userId: text("user_id"),
    authorName: text("author_name"),
    authorEmail: text("author_email"),
    authorUrl: text("author_url"),
    authorIpHash: text("author_ip_hash"),
    userAgent: text("user_agent"),
    content: text("content").notNull(),
    status: text("status").notNull().default("pending"),
    type: text("type").notNull().default("comment"),
    karma: integer("karma").notNull().default(0),
    meta: jsonText<Record<string, unknown>>("meta"),
    ...timestamps(),
  },
  (table) => [
    index("comments_entry_status_idx").on(table.entryId, table.status),
    index("comments_parent_idx").on(table.parentId),
  ],
)

export type Comment = typeof comments.$inferSelect
export type NewComment = typeof comments.$inferInsert
