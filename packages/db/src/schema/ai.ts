import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"
import { jsonText, timestamps } from "./shared.ts"

export const aiConversations = sqliteTable(
  "ai_conversations",
  {
    id: text("id").primaryKey(),
    title: text("title"),
    userId: text("user_id"),
    data: jsonText<Record<string, unknown>>("data"),
    ...timestamps(),
  },
  (table) => [index("ai_conversations_user_idx").on(table.userId)],
)

export const aiMessages = sqliteTable(
  "ai_messages",
  {
    id: text("id").primaryKey(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => aiConversations.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    content: jsonText<unknown>("content"),
    ...timestamps(),
  },
  (table) => [index("ai_messages_conversation_idx").on(table.conversationId)],
)

export const aiRuns = sqliteTable(
  "ai_runs",
  {
    id: text("id").primaryKey(),
    conversationId: text("conversation_id").references(() => aiConversations.id, {
      onDelete: "set null",
    }),
    kind: text("kind").notNull(),
    status: text("status").notNull().default("pending"),
    input: jsonText<unknown>("input"),
    output: jsonText<unknown>("output"),
    model: text("model"),
    usage: jsonText<Record<string, unknown>>("usage"),
    ...timestamps(),
  },
  (table) => [index("ai_runs_status_idx").on(table.status)],
)

export const oauthClients = sqliteTable("oauth_clients", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  secretHash: text("secret_hash"),
  redirectUris: jsonText<string[]>("redirect_uris"),
  scopes: jsonText<string[]>("scopes"),
  createdBy: text("created_by"),
  ...timestamps(),
})

export const oauthGrants = sqliteTable(
  "oauth_grants",
  {
    id: text("id").primaryKey(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClients.id, { onDelete: "cascade" }),
    userId: text("user_id"),
    scope: text("scope"),
    tokenHash: text("token_hash"),
    expiresAt: text("expires_at"),
    revokedAt: text("revoked_at"),
    ...timestamps(),
  },
  (table) => [index("oauth_grants_client_idx").on(table.clientId)],
)

/** Short-lived OAuth 2.1 authorization codes (docs/09 §4); only the hash is stored. */
export const oauthAuthorizationCodes = sqliteTable(
  "oauth_authorization_codes",
  {
    id: text("id").primaryKey(),
    codeHash: text("code_hash").notNull(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClients.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    redirectUri: text("redirect_uri").notNull(),
    scope: text("scope").notNull(),
    codeChallenge: text("code_challenge").notNull(),
    expiresAt: text("expires_at").notNull(),
    usedAt: text("used_at"),
    ...timestamps(),
  },
  (table) => [
    uniqueIndex("oauth_authorization_codes_hash_unique").on(table.codeHash),
    index("oauth_authorization_codes_client_idx").on(table.clientId),
  ],
)

/** Device flow requests (RFC 8628) waiting for approval in the admin. */
export const oauthDeviceCodes = sqliteTable(
  "oauth_device_codes",
  {
    id: text("id").primaryKey(),
    deviceCodeHash: text("device_code_hash").notNull(),
    userCode: text("user_code").notNull(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClients.id, { onDelete: "cascade" }),
    scope: text("scope").notNull(),
    status: text("status").notNull().default("pending"),
    userId: text("user_id"),
    expiresAt: text("expires_at").notNull(),
    interval: integer("interval").notNull().default(5),
    lastPolledAt: text("last_polled_at"),
    ...timestamps(),
  },
  (table) => [
    uniqueIndex("oauth_device_codes_hash_unique").on(table.deviceCodeHash),
    uniqueIndex("oauth_device_codes_user_code_unique").on(table.userCode),
    index("oauth_device_codes_client_idx").on(table.clientId),
  ],
)

export const mcpActivity = sqliteTable(
  "mcp_activity",
  {
    id: text("id").primaryKey(),
    userId: text("user_id"),
    clientId: text("client_id"),
    method: text("method").notNull(),
    tool: text("tool"),
    status: text("status").notNull().default("ok"),
    meta: jsonText<Record<string, unknown>>("meta"),
    at: text("at").notNull(),
    ...timestamps(),
  },
  (table) => [index("mcp_activity_at_idx").on(table.at)],
)

export type AiConversation = typeof aiConversations.$inferSelect
export type NewAiConversation = typeof aiConversations.$inferInsert
export type AiMessage = typeof aiMessages.$inferSelect
export type NewAiMessage = typeof aiMessages.$inferInsert
export type AiRun = typeof aiRuns.$inferSelect
export type NewAiRun = typeof aiRuns.$inferInsert
export type OauthClient = typeof oauthClients.$inferSelect
export type NewOauthClient = typeof oauthClients.$inferInsert
export type OauthGrant = typeof oauthGrants.$inferSelect
export type NewOauthGrant = typeof oauthGrants.$inferInsert
export type OauthAuthorizationCode = typeof oauthAuthorizationCodes.$inferSelect
export type NewOauthAuthorizationCode = typeof oauthAuthorizationCodes.$inferInsert
export type OauthDeviceCode = typeof oauthDeviceCodes.$inferSelect
export type NewOauthDeviceCode = typeof oauthDeviceCodes.$inferInsert
export type McpActivity = typeof mcpActivity.$inferSelect
export type NewMcpActivity = typeof mcpActivity.$inferInsert
