import {
  type AnySQLiteColumn,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core"
import { bylines } from "./auth.ts"
import { collections } from "./content.ts"
import { media } from "./media.ts"
import { jsonText, timestamps } from "./shared.ts"

export const entries = sqliteTable(
  "entries",
  {
    id: text("id").primaryKey(),
    collection: text("collection")
      .notNull()
      .references(() => collections.slug),
    slug: text("slug").notNull(),
    status: text("status").notNull().default("draft"),
    title: text("title"),
    excerpt: text("excerpt"),
    content: jsonText<unknown>("content"),
    contentFormat: text("content_format").notNull().default("blocks"),
    data: jsonText<Record<string, unknown>>("data"),
    styleCandidates: jsonText<string[]>("style_candidates"),
    authorId: text("author_id"),
    primaryBylineId: text("primary_byline_id").references(() => bylines.id, {
      onDelete: "set null",
    }),
    parentId: text("parent_id").references((): AnySQLiteColumn => entries.id, {
      onDelete: "set null",
    }),
    menuOrder: integer("menu_order").notNull().default(0),
    template: text("template"),
    postFormat: text("post_format").notNull().default("standard"),
    featuredMediaId: text("featured_media_id").references(() => media.id, { onDelete: "set null" }),
    password: text("password"),
    commentStatus: text("comment_status").notNull().default("open"),
    sticky: integer("sticky", { mode: "boolean" }).notNull().default(false),
    locale: text("locale").notNull().default("en"),
    translationGroup: text("translation_group").notNull(),
    version: integer("version").notNull().default(1),
    liveRevisionId: text("live_revision_id").references((): AnySQLiteColumn => revisions.id, {
      onDelete: "set null",
    }),
    draftRevisionId: text("draft_revision_id").references((): AnySQLiteColumn => revisions.id, {
      onDelete: "set null",
    }),
    publishedAt: text("published_at"),
    scheduledAt: text("scheduled_at"),
    deletedAt: text("deleted_at"),
    wordCount: integer("word_count").notNull().default(0),
    readingTime: integer("reading_time").notNull().default(0),
    ...timestamps(),
  },
  (table) => [
    uniqueIndex("entries_collection_slug_locale_unique").on(
      table.collection,
      table.slug,
      table.locale,
    ),
    index("entries_collection_status_published_idx").on(
      table.collection,
      table.status,
      table.publishedAt,
    ),
    index("entries_translation_group_idx").on(table.translationGroup),
    index("entries_parent_menu_order_idx").on(table.parentId, table.menuOrder),
    index("entries_author_idx").on(table.authorId),
    index("entries_deleted_at_idx").on(table.deletedAt),
  ],
)

export const revisions = sqliteTable(
  "revisions",
  {
    id: text("id").primaryKey(),
    entryId: text("entry_id")
      .notNull()
      .references(() => entries.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    title: text("title"),
    excerpt: text("excerpt"),
    content: jsonText<unknown>("content"),
    data: jsonText<Record<string, unknown>>("data"),
    meta: jsonText<Record<string, unknown>>("meta"),
    authorId: text("author_id"),
    note: text("note"),
    ...timestamps(),
  },
  (table) => [index("revisions_entry_created_idx").on(table.entryId, table.createdAt)],
)

export type Entry = typeof entries.$inferSelect
export type NewEntry = typeof entries.$inferInsert
export type Revision = typeof revisions.$inferSelect
export type NewRevision = typeof revisions.$inferInsert
