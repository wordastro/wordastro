import { sql } from "drizzle-orm"
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"
import { jsonText, timestamps } from "./shared.ts"

export const jobs = sqliteTable(
  "jobs",
  {
    id: text("id").primaryKey(),
    hook: text("hook").notNull(),
    args: jsonText<unknown>("args"),
    group: text("group").notNull().default("default"),
    status: text("status").notNull().default("pending"),
    scheduledAt: text("scheduled_at").notNull(),
    recurrence: text("recurrence"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    claimedBy: text("claimed_by"),
    claimedAt: text("claimed_at"),
    idempotencyKey: text("idempotency_key"),
    flowId: text("flow_id"),
    ...timestamps(),
  },
  (table) => [
    index("jobs_status_scheduled_idx").on(table.status, table.scheduledAt),
    uniqueIndex("jobs_idempotency_key_unique")
      .on(table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
  ],
)

export const redirects = sqliteTable(
  "redirects",
  {
    id: text("id").primaryKey(),
    source: text("source").notNull(),
    target: text("target"),
    match: text("match").notNull().default("exact"),
    code: integer("code").notNull().default(301),
    category: text("category"),
    enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
    hits: integer("hits").notNull().default(0),
    lastHitAt: text("last_hit_at"),
    ...timestamps(),
  },
  (table) => [uniqueIndex("redirects_source_match_unique").on(table.source, table.match)],
)

export const notFoundLog = sqliteTable(
  "not_found_log",
  {
    id: text("id").primaryKey(),
    path: text("path").notNull(),
    referrer: text("referrer"),
    userAgent: text("user_agent"),
    hits: integer("hits").notNull().default(1),
    lastSeen: text("last_seen").notNull(),
    ...timestamps(),
  },
  (table) => [uniqueIndex("not_found_log_path_unique").on(table.path)],
)

export const auditLog = sqliteTable(
  "audit_log",
  {
    id: text("id").primaryKey(),
    actorId: text("actor_id"),
    action: text("action").notNull(),
    objectKind: text("object_kind"),
    objectId: text("object_id"),
    ipHash: text("ip_hash"),
    meta: jsonText<Record<string, unknown>>("meta"),
    at: text("at").notNull(),
    ...timestamps(),
  },
  (table) => [index("audit_log_object_idx").on(table.objectKind, table.objectId)],
)

export type Job = typeof jobs.$inferSelect
export type NewJob = typeof jobs.$inferInsert
export type Redirect = typeof redirects.$inferSelect
export type NewRedirect = typeof redirects.$inferInsert
export type NotFoundLog = typeof notFoundLog.$inferSelect
export type NewNotFoundLog = typeof notFoundLog.$inferInsert
export type AuditLog = typeof auditLog.$inferSelect
export type NewAuditLog = typeof auditLog.$inferInsert
