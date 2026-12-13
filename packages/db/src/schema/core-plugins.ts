import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"
import { entries } from "./entries.ts"
import { jsonText, timestamps } from "./shared.ts"

export const fieldGroups = sqliteTable(
  "field_groups",
  {
    key: text("key").primaryKey(),
    title: text("title").notNull(),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    location: jsonText<unknown>("location"),
    fields: jsonText<unknown>("fields"),
    settings: jsonText<Record<string, unknown>>("settings"),
    localJsonHash: text("local_json_hash"),
    menuOrder: integer("menu_order").notNull().default(0),
    status: text("status").notNull().default("publish"),
    source: text("source").notNull().default("db"),
    modified: integer("modified").notNull().default(0),
    revision: integer("revision").notNull().default(1),
    ...timestamps(),
  },
  (table) => [index("field_groups_status_idx").on(table.status)],
)

export const translations = sqliteTable(
  "translations",
  {
    group: text("group").notNull(),
    name: text("name").notNull(),
    source: text("source"),
    locale: text("locale").notNull(),
    value: text("value").notNull(),
    context: text("context"),
    ...timestamps(),
  },
  (table) => [primaryKey({ columns: [table.group, table.name, table.locale] })],
)

export const seoLinks = sqliteTable(
  "seo_links",
  {
    id: text("id").primaryKey(),
    fromEntryId: text("from_entry_id")
      .notNull()
      .references(() => entries.id, { onDelete: "cascade" }),
    toEntryId: text("to_entry_id").references(() => entries.id, { onDelete: "set null" }),
    toUrl: text("to_url"),
    kind: text("kind").notNull().default("internal"),
    ...timestamps(),
  },
  (table) => [
    index("seo_links_from_idx").on(table.fromEntryId),
    index("seo_links_to_idx").on(table.toEntryId),
  ],
)

export const formEntries = sqliteTable(
  "form_entries",
  {
    id: text("id").primaryKey(),
    formId: text("form_id").notNull(),
    data: jsonText<Record<string, unknown>>("data"),
    meta: jsonText<Record<string, unknown>>("meta"),
    mailStatus: text("mail_status").notNull().default("pending"),
    ...timestamps(),
  },
  (table) => [index("form_entries_form_idx").on(table.formId)],
)

export const emailLog = sqliteTable(
  "email_log",
  {
    id: text("id").primaryKey(),
    toAddress: text("to_address").notNull(),
    subject: text("subject"),
    status: text("status").notNull().default("queued"),
    error: text("error"),
    sentAt: text("sent_at"),
    ...timestamps(),
  },
  (table) => [index("email_log_sent_idx").on(table.sentAt)],
)

export const emailEvents = sqliteTable(
  "email_events",
  {
    id: text("id").primaryKey(),
    emailLogId: text("email_log_id")
      .notNull()
      .references(() => emailLog.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    url: text("url"),
    meta: jsonText<Record<string, unknown>>("meta"),
    at: text("at").notNull(),
    ...timestamps(),
  },
  (table) => [index("email_events_log_idx").on(table.emailLogId)],
)

export const smtpConnections = sqliteTable(
  "smtp_connections",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    host: text("host"),
    port: integer("port"),
    secure: integer("secure", { mode: "boolean" }).notNull().default(true),
    username: text("username"),
    secret: text("secret"),
    fromAddress: text("from_address"),
    active: integer("active", { mode: "boolean" }).notNull().default(false),
    ...timestamps(),
  },
  (table) => [uniqueIndex("smtp_connections_name_unique").on(table.name)],
)

export const securityLockouts = sqliteTable(
  "security_lockouts",
  {
    id: text("id").primaryKey(),
    key: text("key").notNull(),
    kind: text("kind").notNull().default("ip"),
    attempts: integer("attempts").notNull().default(0),
    lockedUntil: text("locked_until"),
    ...timestamps(),
  },
  (table) => [uniqueIndex("security_lockouts_key_unique").on(table.key)],
)

export const securityFindings = sqliteTable(
  "security_findings",
  {
    id: text("id").primaryKey(),
    kind: text("kind").notNull(),
    severity: text("severity").notNull().default("low"),
    status: text("status").notNull().default("open"),
    data: jsonText<Record<string, unknown>>("data"),
    detectedAt: text("detected_at").notNull(),
    ...timestamps(),
  },
  (table) => [index("security_findings_status_idx").on(table.status)],
)

export const cacheTags = sqliteTable(
  "cache_tags",
  {
    tag: text("tag").notNull(),
    urlKey: text("url_key").notNull(),
    ...timestamps(),
  },
  (table) => [
    primaryKey({ columns: [table.tag, table.urlKey] }),
    index("cache_tags_url_idx").on(table.urlKey),
  ],
)

export type FieldGroup = typeof fieldGroups.$inferSelect
export type NewFieldGroup = typeof fieldGroups.$inferInsert
export type Translation = typeof translations.$inferSelect
export type NewTranslation = typeof translations.$inferInsert
export type SeoLink = typeof seoLinks.$inferSelect
export type NewSeoLink = typeof seoLinks.$inferInsert
export type FormEntry = typeof formEntries.$inferSelect
export type NewFormEntry = typeof formEntries.$inferInsert
export type EmailLog = typeof emailLog.$inferSelect
export type NewEmailLog = typeof emailLog.$inferInsert
export type EmailEvent = typeof emailEvents.$inferSelect
export type NewEmailEvent = typeof emailEvents.$inferInsert
export type SmtpConnection = typeof smtpConnections.$inferSelect
export type NewSmtpConnection = typeof smtpConnections.$inferInsert
export type SecurityLockout = typeof securityLockouts.$inferSelect
export type NewSecurityLockout = typeof securityLockouts.$inferInsert
export type SecurityFinding = typeof securityFindings.$inferSelect
export type NewSecurityFinding = typeof securityFindings.$inferInsert
export type CacheTag = typeof cacheTags.$inferSelect
export type NewCacheTag = typeof cacheTags.$inferInsert
