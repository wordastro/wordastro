import {
  type AnySQLiteColumn,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core"
import { jsonText, timestamps } from "./shared.ts"

export const taxonomies = sqliteTable("taxonomies", {
  name: text("name").primaryKey(),
  label: text("label").notNull(),
  labelSingular: text("label_singular").notNull(),
  description: text("description"),
  hierarchical: integer("hierarchical", { mode: "boolean" }).notNull().default(false),
  collections: jsonText<string[]>("collections").notNull(),
  public: integer("public", { mode: "boolean" }).notNull().default(true),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  showUi: integer("show_ui", { mode: "boolean" }).notNull().default(true),
  showInMenu: integer("show_in_menu", { mode: "boolean" }).notNull().default(true),
  showInRest: integer("show_in_rest", { mode: "boolean" }).notNull().default(true),
  restBase: text("rest_base"),
  showTagcloud: integer("show_tagcloud", { mode: "boolean" }).notNull().default(false),
  showInQuickEdit: integer("show_in_quick_edit", { mode: "boolean" }).notNull().default(true),
  showAdminColumn: integer("show_admin_column", { mode: "boolean" }).notNull().default(false),
  rewriteSlug: text("rewrite_slug"),
  labels: jsonText<Record<string, unknown>>("labels"),
  locale: text("locale").notNull().default("en"),
  translationGroup: text("translation_group"),
  source: text("source").notNull().default("core"),
  ...timestamps(),
})

export const terms = sqliteTable(
  "terms",
  {
    id: text("id").primaryKey(),
    taxonomy: text("taxonomy")
      .notNull()
      .references(() => taxonomies.name, { onDelete: "cascade" }),
    slug: text("slug").notNull(),
    label: text("label").notNull(),
    description: text("description"),
    parentId: text("parent_id").references((): AnySQLiteColumn => terms.id, {
      onDelete: "set null",
    }),
    sortOrder: integer("sort_order").notNull().default(0),
    locale: text("locale").notNull().default("en"),
    translationGroup: text("translation_group").notNull(),
    count: integer("count").notNull().default(0),
    data: jsonText<Record<string, unknown>>("data"),
    ...timestamps(),
  },
  (table) => [
    uniqueIndex("terms_taxonomy_slug_locale_unique").on(table.taxonomy, table.slug, table.locale),
    index("terms_translation_group_idx").on(table.translationGroup),
    index("terms_parent_idx").on(table.parentId),
  ],
)

export const entryTerms = sqliteTable(
  "entry_terms",
  {
    entryGroup: text("entry_group").notNull(),
    termGroup: text("term_group").notNull(),
    taxonomy: text("taxonomy")
      .notNull()
      .references(() => taxonomies.name, { onDelete: "cascade" }),
    sortOrder: integer("sort_order").notNull().default(0),
    ...timestamps(),
  },
  (table) => [
    primaryKey({ columns: [table.entryGroup, table.termGroup, table.taxonomy] }),
    index("entry_terms_entry_idx").on(table.entryGroup),
    index("entry_terms_term_idx").on(table.termGroup),
  ],
)

export type Taxonomy = typeof taxonomies.$inferSelect
export type NewTaxonomy = typeof taxonomies.$inferInsert
export type Term = typeof terms.$inferSelect
export type NewTerm = typeof terms.$inferInsert
export type EntryTerm = typeof entryTerms.$inferSelect
export type NewEntryTerm = typeof entryTerms.$inferInsert
