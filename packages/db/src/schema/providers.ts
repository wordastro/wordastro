import { sql } from "drizzle-orm"
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"
import { jsonText, timestamps } from "./shared.ts"

/** Provider registry catalog (docs/10 provider.md §6, docs/03 §11.2). */
export const providers = sqliteTable(
  "providers",
  {
    id: text("id").primaryKey(),
    pluginId: text("plugin_id").notNull(),
    contract: text("contract").notNull(),
    major: integer("major").notNull(),
    kind: text("kind").notNull().default("builtin"),
    endpoint: text("endpoint"),
    secretRef: text("secret_ref"),
    status: text("status").notNull().default("active"),
    conformanceAt: text("conformance_at"),
    conformanceResult: jsonText<Record<string, unknown>>("conformance_result"),
    ...timestamps(),
  },
  (table) => [
    uniqueIndex("providers_plugin_contract_major_unique").on(
      table.pluginId,
      table.contract,
      table.major,
    ),
  ],
)

export type Provider = typeof providers.$inferSelect
export type NewProvider = typeof providers.$inferInsert

/** Multi-step provider flow instance (docs/10 provider.md §10, docs/03 §11.2). */
export const providerFlows = sqliteTable("provider_flows", {
  id: text("id").primaryKey(),
  flow: text("flow").notNull(),
  triggerEvent: text("trigger_event").notNull(),
  step: integer("step").notNull().default(0),
  status: text("status").notNull().default("running"),
  data: jsonText<Record<string, unknown>>("data"),
  ...timestamps(),
})

/** Timed hold reserved by a provider flow to prevent overlapping bookings (docs/10 §10). */
export const providerHolds = sqliteTable(
  "provider_holds",
  {
    id: text("id").primaryKey(),
    contract: text("contract").notNull(),
    resourceKey: text("resource_key").notNull(),
    startsAt: text("starts_at").notNull(),
    endsAt: text("ends_at").notNull(),
    expiresAt: text("expires_at").notNull(),
    ref: text("ref").notNull(),
    flowId: text("flow_id"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("provider_holds_resource_expires_idx").on(
      table.contract,
      table.resourceKey,
      table.expiresAt,
    ),
  ],
)

export type ProviderFlow = typeof providerFlows.$inferSelect
export type NewProviderFlow = typeof providerFlows.$inferInsert
export type ProviderHold = typeof providerHolds.$inferSelect
export type NewProviderHold = typeof providerHolds.$inferInsert

/** Versioned definition plugin bodies; one `active` version per plugin enforced by a partial index. */
export const definitions = sqliteTable(
  "definitions",
  {
    id: text("id").primaryKey(),
    pluginId: text("plugin_id").notNull(),
    version: integer("version").notNull(),
    body: jsonText<Record<string, unknown>>("body").notNull(),
    status: text("status").notNull().default("draft"),
    source: text("source").notNull().default("user"),
    createdBy: text("created_by"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("definitions_plugin_version_unique").on(table.pluginId, table.version),
    uniqueIndex("definitions_active_unique")
      .on(table.pluginId)
      .where(sql`${table.status} = 'active'`),
  ],
)

/** Generic definition data records; every definition plugin shares this table (docs/03 §11.2). */
export const definitionRecords = sqliteTable(
  "definition_records",
  {
    id: text("id").primaryKey(),
    pluginId: text("plugin_id").notNull(),
    collection: text("collection").notNull(),
    data: jsonText<unknown>("data").notNull(),
    userId: text("user_id"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    index("definition_records_plugin_collection_idx").on(
      table.pluginId,
      table.collection,
      table.createdAt,
    ),
  ],
)

/** Changeset Inbox rows: pending proposals awaiting a human merge/reject/revert (docs/03 §11.2). */
export const changesets = sqliteTable(
  "changesets",
  {
    id: text("id").primaryKey(),
    kind: text("kind").notNull(),
    target: text("target").notNull(),
    diff: jsonText<Record<string, unknown>>("diff"),
    capabilities: jsonText<string[]>("capabilities"),
    allowedHosts: jsonText<string[]>("allowed_hosts"),
    status: text("status").notNull().default("pending"),
    source: text("source").notNull().default("user"),
    authorId: text("author_id"),
    decidedBy: text("decided_by"),
    decidedAt: text("decided_at"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("changesets_status_created_idx").on(table.status, table.createdAt)],
)

export type Changeset = typeof changesets.$inferSelect
export type NewChangeset = typeof changesets.$inferInsert

export type Definition = typeof definitions.$inferSelect
export type NewDefinition = typeof definitions.$inferInsert
export type DefinitionRecord = typeof definitionRecords.$inferSelect
export type NewDefinitionRecord = typeof definitionRecords.$inferInsert
