import { index, sqliteTable, text } from "drizzle-orm/sqlite-core"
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
export type McpActivity = typeof mcpActivity.$inferSelect
export type NewMcpActivity = typeof mcpActivity.$inferInsert
