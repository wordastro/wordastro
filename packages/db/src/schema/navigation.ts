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

export const menus = sqliteTable(
  "menus",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    label: text("label").notNull(),
    locale: text("locale").notNull().default("en"),
    translationGroup: text("translation_group").notNull(),
    data: jsonText<Record<string, unknown>>("data"),
    ...timestamps(),
  },
  (table) => [uniqueIndex("menus_name_unique").on(table.name)],
)

export const menuItems = sqliteTable(
  "menu_items",
  {
    id: text("id").primaryKey(),
    menuId: text("menu_id")
      .notNull()
      .references(() => menus.id, { onDelete: "cascade" }),
    parentId: text("parent_id").references((): AnySQLiteColumn => menuItems.id, {
      onDelete: "cascade",
    }),
    sortOrder: integer("sort_order").notNull().default(0),
    kind: text("kind").notNull().default("custom"),
    label: text("label").notNull(),
    url: text("url"),
    refGroup: text("ref_group"),
    collection: text("collection"),
    taxonomy: text("taxonomy"),
    target: text("target"),
    titleAttr: text("title_attr"),
    cssClasses: text("css_classes"),
    rel: text("rel"),
    description: text("description"),
    data: jsonText<Record<string, unknown>>("data"),
    ...timestamps(),
  },
  (table) => [index("menu_items_menu_sort_idx").on(table.menuId, table.sortOrder)],
)

export const menuLocations = sqliteTable(
  "menu_locations",
  {
    location: text("location").notNull(),
    menuId: text("menu_id").references(() => menus.id, { onDelete: "set null" }),
    locale: text("locale").notNull().default("en"),
    ...timestamps(),
  },
  (table) => [primaryKey({ columns: [table.location, table.locale] })],
)

export const widgetAreas = sqliteTable(
  "widget_areas",
  {
    name: text("name").primaryKey(),
    label: text("label").notNull(),
    description: text("description"),
    theme: text("theme"),
    sortOrder: integer("sort_order").notNull().default(0),
    revision: integer("revision").notNull().default(1),
    ...timestamps(),
  },
  (table) => [index("widget_areas_theme_idx").on(table.theme)],
)

export const widgets = sqliteTable(
  "widgets",
  {
    id: text("id").primaryKey(),
    area: text("area")
      .notNull()
      .references(() => widgetAreas.name, { onDelete: "cascade" }),
    sortOrder: integer("sort_order").notNull().default(0),
    kind: text("kind").notNull().default("blocks"),
    title: text("title"),
    content: jsonText<unknown>("content"),
    menuName: text("menu_name"),
    componentId: text("component_id"),
    props: jsonText<Record<string, unknown>>("props"),
    updatedBy: text("updated_by"),
    ...timestamps(),
  },
  (table) => [index("widgets_area_sort_idx").on(table.area, table.sortOrder)],
)

export const patterns = sqliteTable(
  "patterns",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    keywords: jsonText<string[]>("keywords"),
    categories: jsonText<string[]>("categories"),
    content: jsonText<unknown>("content"),
    synced: integer("synced", { mode: "boolean" }).notNull().default(false),
    source: text("source").notNull().default("user"),
    ...timestamps(),
  },
  (table) => [uniqueIndex("patterns_slug_unique").on(table.slug)],
)

export const blockTypes = sqliteTable(
  "block_types",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull(),
    label: text("label").notNull(),
    category: text("category"),
    icon: text("icon"),
    description: text("description"),
    currentVersion: integer("current_version").notNull().default(1),
    versions: jsonText<unknown[]>("versions"),
    ...timestamps(),
  },
  (table) => [uniqueIndex("block_types_slug_unique").on(table.slug)],
)

export const themeTemplates = sqliteTable(
  "theme_templates",
  {
    id: text("id").primaryKey(),
    theme: text("theme").notNull(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    content: jsonText<unknown>("content"),
    status: text("status").notNull().default("draft"),
    source: text("source").notNull().default("theme"),
    revision: integer("revision").notNull().default(1),
    modified: text("modified"),
    modifiedBy: text("modified_by"),
    ...timestamps(),
  },
  (table) => [uniqueIndex("theme_templates_theme_slug_unique").on(table.theme, table.slug)],
)

export const themeTemplateParts = sqliteTable(
  "theme_template_parts",
  {
    id: text("id").primaryKey(),
    theme: text("theme").notNull(),
    slug: text("slug").notNull(),
    area: text("area").notNull().default("custom"),
    title: text("title").notNull(),
    content: jsonText<unknown>("content"),
    status: text("status").notNull().default("draft"),
    source: text("source").notNull().default("theme"),
    revision: integer("revision").notNull().default(1),
    modified: text("modified"),
    ...timestamps(),
  },
  (table) => [uniqueIndex("theme_template_parts_theme_slug_unique").on(table.theme, table.slug)],
)

export type Menu = typeof menus.$inferSelect
export type NewMenu = typeof menus.$inferInsert
export type MenuItem = typeof menuItems.$inferSelect
export type NewMenuItem = typeof menuItems.$inferInsert
export type MenuLocation = typeof menuLocations.$inferSelect
export type NewMenuLocation = typeof menuLocations.$inferInsert
export type WidgetArea = typeof widgetAreas.$inferSelect
export type NewWidgetArea = typeof widgetAreas.$inferInsert
export type Widget = typeof widgets.$inferSelect
export type NewWidget = typeof widgets.$inferInsert
export type Pattern = typeof patterns.$inferSelect
export type NewPattern = typeof patterns.$inferInsert
export type BlockType = typeof blockTypes.$inferSelect
export type NewBlockType = typeof blockTypes.$inferInsert
export type ThemeTemplate = typeof themeTemplates.$inferSelect
export type NewThemeTemplate = typeof themeTemplates.$inferInsert
export type ThemeTemplatePart = typeof themeTemplateParts.$inferSelect
export type NewThemeTemplatePart = typeof themeTemplateParts.$inferInsert
