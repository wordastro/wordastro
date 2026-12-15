// Versioned template components (docs/21 §10): pushed `.astro` files as validated JSON documents,
// plus the browser assets (island scripts) served under `/_wa/c/<name>@<hash>/…`.
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"
import { jsonText, timestamps } from "./shared.ts"

export const components = sqliteTable("components", {
  name: text("name").primaryKey(),
  label: text("label").notNull(),
  description: text("description"),
  version: integer("version").notNull().default(1),
  hash: text("hash").notNull(),
  document: jsonText<unknown>("document").notNull(),
  source: text("source"),
  sourceHash: text("source_hash"),
  status: text("status").notNull().default("active"),
  ...timestamps(),
})

export const componentVersions = sqliteTable(
  "component_versions",
  {
    id: text("id").primaryKey(),
    componentName: text("component_name")
      .notNull()
      .references(() => components.name, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    hash: text("hash").notNull(),
    document: jsonText<unknown>("document").notNull(),
    source: text("source"),
    sourceHash: text("source_hash"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("component_versions_name_version_unique").on(table.componentName, table.version),
    index("component_versions_name_hash_idx").on(table.componentName, table.hash),
  ],
)

export const componentAssets = sqliteTable(
  "component_assets",
  {
    id: text("id").primaryKey(),
    componentName: text("component_name")
      .notNull()
      .references(() => components.name, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    path: text("path").notNull(),
    contentType: text("content_type").notNull(),
    content: text("content").notNull(),
    size: integer("size").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("component_assets_name_version_path_unique").on(
      table.componentName,
      table.version,
      table.path,
    ),
  ],
)

export type Component = typeof components.$inferSelect
export type ComponentVersion = typeof componentVersions.$inferSelect
export type ComponentAsset = typeof componentAssets.$inferSelect
