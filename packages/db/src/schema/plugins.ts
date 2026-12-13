import { index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core"
import { jsonText, timestamps } from "./shared.ts"

export const plugins = sqliteTable("plugins", {
  id: text("id").primaryKey(),
  version: text("version").notNull(),
  format: text("format").notNull().default("native"),
  source: text("source").notNull().default("config"),
  status: text("status").notNull().default("inactive"),
  grantedCapabilities: jsonText<string[]>("granted_capabilities"),
  allowedHosts: jsonText<string[]>("allowed_hosts"),
  bundleKey: text("bundle_key"),
  checksum: text("checksum"),
  publisherDid: text("publisher_did"),
  installedAt: text("installed_at"),
  ...timestamps(),
})

export const pluginStorage = sqliteTable(
  "plugin_storage",
  {
    pluginId: text("plugin_id")
      .notNull()
      .references(() => plugins.id, { onDelete: "cascade" }),
    collection: text("collection").notNull(),
    id: text("id").notNull(),
    data: jsonText<Record<string, unknown>>("data"),
    revision: integer("revision").notNull().default(1),
    ...timestamps(),
  },
  (table) => [primaryKey({ columns: [table.pluginId, table.collection, table.id] })],
)

export const trustedKeys = sqliteTable("trusted_keys", {
  id: text("id").primaryKey(),
  label: text("label").notNull(),
  publicKey: text("public_key").notNull(),
  kind: text("kind").notNull().default("ed25519"),
  addedBy: text("added_by"),
  ...timestamps(),
})

export const privacyRequests = sqliteTable(
  "privacy_requests",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    kind: text("kind").notNull(),
    status: text("status").notNull().default("pending"),
    tokenHash: text("token_hash"),
    completedAt: text("completed_at"),
    fileKey: text("file_key"),
    ...timestamps(),
  },
  (table) => [index("privacy_requests_status_idx").on(table.status)],
)

export type Plugin = typeof plugins.$inferSelect
export type NewPlugin = typeof plugins.$inferInsert
export type PluginStorage = typeof pluginStorage.$inferSelect
export type NewPluginStorage = typeof pluginStorage.$inferInsert
export type TrustedKey = typeof trustedKeys.$inferSelect
export type NewTrustedKey = typeof trustedKeys.$inferInsert
export type PrivacyRequest = typeof privacyRequests.$inferSelect
export type NewPrivacyRequest = typeof privacyRequests.$inferInsert
