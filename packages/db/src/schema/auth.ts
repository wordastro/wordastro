import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"
import { media } from "./media.ts"
import { jsonText, timestamps } from "./shared.ts"

export const userMeta = sqliteTable(
  "user_meta",
  {
    userId: text("user_id").notNull(),
    key: text("key").notNull(),
    value: jsonText<unknown>("value"),
    ...timestamps(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.key] })],
)

export const roles = sqliteTable("roles", {
  name: text("name").primaryKey(),
  label: text("label").notNull(),
  level: integer("level").notNull().default(10),
  capabilities: jsonText<string[]>("capabilities").notNull(),
  ...timestamps(),
})

export const bylines = sqliteTable(
  "bylines",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull(),
    displayName: text("display_name").notNull(),
    bio: text("bio"),
    websiteUrl: text("website_url"),
    avatarMediaId: text("avatar_media_id").references(() => media.id, { onDelete: "set null" }),
    userId: text("user_id"),
    isGuest: integer("is_guest", { mode: "boolean" }).notNull().default(false),
    locale: text("locale").notNull().default("en"),
    translationGroup: text("translation_group").notNull(),
    ...timestamps(),
  },
  (table) => [uniqueIndex("bylines_slug_unique").on(table.slug)],
)

export const entryBylines = sqliteTable(
  "entry_bylines",
  {
    entryGroup: text("entry_group").notNull(),
    bylineId: text("byline_id")
      .notNull()
      .references(() => bylines.id, { onDelete: "cascade" }),
    roleLabel: text("role_label"),
    sortOrder: integer("sort_order").notNull().default(0),
    ...timestamps(),
  },
  (table) => [
    primaryKey({ columns: [table.entryGroup, table.bylineId] }),
    index("entry_bylines_group_idx").on(table.entryGroup),
  ],
)

export const invites = sqliteTable(
  "invites",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    role: text("role").notNull(),
    tokenHash: text("token_hash").notNull(),
    expiresAt: text("expires_at").notNull(),
    invitedBy: text("invited_by"),
    ...timestamps(),
  },
  (table) => [uniqueIndex("invites_token_hash_unique").on(table.tokenHash)],
)

export type UserMeta = typeof userMeta.$inferSelect
export type NewUserMeta = typeof userMeta.$inferInsert
export type Role = typeof roles.$inferSelect
export type NewRole = typeof roles.$inferInsert
export type Byline = typeof bylines.$inferSelect
export type NewByline = typeof bylines.$inferInsert
export type EntryByline = typeof entryBylines.$inferSelect
export type NewEntryByline = typeof entryBylines.$inferInsert
export type Invite = typeof invites.$inferSelect
export type NewInvite = typeof invites.$inferInsert
