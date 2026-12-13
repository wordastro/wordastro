import {
  type AnySQLiteColumn,
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core"
import { jsonText, timestamps } from "./shared.ts"

export const mediaFolders = sqliteTable("media_folders", {
  id: text("id").primaryKey(),
  parentId: text("parent_id").references((): AnySQLiteColumn => mediaFolders.id, {
    onDelete: "cascade",
  }),
  name: text("name").notNull(),
  ...timestamps(),
})

export const media = sqliteTable(
  "media",
  {
    id: text("id").primaryKey(),
    folderId: text("folder_id").references(() => mediaFolders.id, { onDelete: "set null" }),
    storageKey: text("storage_key").notNull(),
    filename: text("filename").notNull(),
    mime: text("mime").notNull(),
    size: integer("size").notNull().default(0),
    width: integer("width"),
    height: integer("height"),
    duration: integer("duration"),
    title: text("title"),
    alt: text("alt"),
    caption: text("caption"),
    description: text("description"),
    focalX: real("focal_x"),
    focalY: real("focal_y"),
    placeholder: text("placeholder"),
    contentHash: text("content_hash"),
    provider: text("provider").notNull().default("local"),
    status: text("status").notNull().default("pending"),
    authorId: text("author_id"),
    variants: jsonText<Record<string, unknown>>("variants"),
    meta: jsonText<Record<string, unknown>>("meta"),
    ...timestamps(),
  },
  (table) => [
    uniqueIndex("media_storage_key_unique").on(table.storageKey),
    index("media_folder_idx").on(table.folderId),
  ],
)

export const mediaUsage = sqliteTable(
  "media_usage",
  {
    mediaId: text("media_id")
      .notNull()
      .references(() => media.id, { onDelete: "cascade" }),
    sourceKind: text("source_kind").notNull(),
    sourceId: text("source_id").notNull(),
    fieldPath: text("field_path").notNull(),
    ...timestamps(),
  },
  (table) => [
    index("media_usage_source_idx").on(table.sourceKind, table.sourceId),
    index("media_usage_media_idx").on(table.mediaId),
  ],
)

export const fontFamilies = sqliteTable(
  "font_families",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    provider: text("provider").notNull().default("local"),
    settings: jsonText<Record<string, unknown>>("settings"),
    ...timestamps(),
  },
  (table) => [uniqueIndex("font_families_slug_unique").on(table.slug)],
)

export const fontFaces = sqliteTable(
  "font_faces",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => fontFamilies.id, { onDelete: "cascade" }),
    weight: integer("weight").notNull().default(400),
    style: text("style").notNull().default("normal"),
    srcMediaId: text("src_media_id").references(() => media.id, { onDelete: "set null" }),
    unicodeRange: text("unicode_range"),
    display: text("display").notNull().default("swap"),
    ...timestamps(),
  },
  (table) => [index("font_faces_family_idx").on(table.familyId)],
)

export type MediaFolder = typeof mediaFolders.$inferSelect
export type NewMediaFolder = typeof mediaFolders.$inferInsert
export type Media = typeof media.$inferSelect
export type NewMedia = typeof media.$inferInsert
export type MediaUsage = typeof mediaUsage.$inferSelect
export type NewMediaUsage = typeof mediaUsage.$inferInsert
export type FontFamily = typeof fontFamilies.$inferSelect
export type NewFontFamily = typeof fontFamilies.$inferInsert
export type FontFace = typeof fontFaces.$inferSelect
export type NewFontFace = typeof fontFaces.$inferInsert
