import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"
import { jsonText, timestamps } from "./shared.ts"

export const collections = sqliteTable(
  "collections",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull(),
    label: text("label").notNull(),
    labelSingular: text("label_singular").notNull(),
    description: text("description"),
    icon: text("icon"),
    supports: jsonText<string[]>("supports").notNull(),
    hierarchical: integer("hierarchical", { mode: "boolean" }).notNull().default(false),
    routable: integer("routable", { mode: "boolean" }).notNull().default(true),
    urlPattern: text("url_pattern"),
    hasArchive: text("has_archive"),
    hidden: integer("hidden", { mode: "boolean" }).notNull().default(false),
    group: text("group"),
    sortOrder: integer("sort_order").notNull().default(0),
    commentsEnabled: integer("comments_enabled", { mode: "boolean" }).notNull().default(false),
    editLocking: integer("edit_locking", { mode: "boolean" }).notNull().default(true),
    titleField: text("title_field"),
    dateField: text("date_field"),
    adminConfig: jsonText<Record<string, unknown>>("admin_config"),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    showInRest: integer("show_in_rest", { mode: "boolean" }).notNull().default(true),
    restBase: text("rest_base"),
    deleteWithUser: integer("delete_with_user", { mode: "boolean" }).notNull().default(false),
    labels: jsonText<Record<string, unknown>>("labels"),
    source: text("source").notNull(),
    ...timestamps(),
  },
  (table) => [uniqueIndex("collections_slug_unique").on(table.slug)],
)

export const fields = sqliteTable(
  "fields",
  {
    id: text("id").primaryKey(),
    collectionId: text("collection_id").references(() => collections.id, { onDelete: "cascade" }),
    owner: text("owner"),
    groupId: text("group_id"),
    slug: text("slug").notNull(),
    label: text("label").notNull(),
    instructions: text("instructions"),
    type: text("type").notNull(),
    required: integer("required", { mode: "boolean" }).notNull().default(false),
    unique: integer("unique", { mode: "boolean" }).notNull().default(false),
    defaultValue: jsonText<unknown>("default_value"),
    validation: jsonText<Record<string, unknown>>("validation"),
    widget: text("widget"),
    options: jsonText<Record<string, unknown>>("options"),
    conditional: jsonText<unknown>("conditional"),
    searchable: integer("searchable", { mode: "boolean" }).notNull().default(false),
    indexed: integer("indexed", { mode: "boolean" }).notNull().default(false),
    translatable: integer("translatable", { mode: "boolean" }).notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    wrapper: jsonText<Record<string, unknown>>("wrapper"),
    ...timestamps(),
  },
  (table) => [
    index("fields_collection_idx").on(table.collectionId),
    uniqueIndex("fields_collection_slug_unique").on(table.collectionId, table.slug),
  ],
)

export type Collection = typeof collections.$inferSelect
export type NewCollection = typeof collections.$inferInsert
export type Field = typeof fields.$inferSelect
export type NewField = typeof fields.$inferInsert
