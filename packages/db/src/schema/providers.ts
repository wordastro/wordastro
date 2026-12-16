import { integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"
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
