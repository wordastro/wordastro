// Users (docs/06 §9, docs/04 §6): list with role tabs, one user and the role catalogue.
// Profile fields beyond the Better Auth columns live in `user_meta`; the display name is `user.name`.
import { entries, roles, type User, user, userMeta } from "@wa/db"
import { and, count, desc, eq, exists, inArray, isNull, or, sql } from "drizzle-orm"
import { z } from "zod"
import { BUILTIN_ROLES } from "../auth/capabilities.ts"
import { msg } from "../msg.ts"
import {
  notFound,
  parseInput,
  ROLE_LEVELS,
  requireCan,
  type ServiceContext,
  ServiceError,
} from "./context.ts"
import { escapeLike } from "./media.ts"

export const ADMIN_COLORS = [
  "default",
  "fresh",
  "light",
  "blue",
  "coffee",
  "ectoplasm",
  "midnight",
  "ocean",
  "sunrise",
] as const

/** API field → `user_meta` key (classic meta key names). */
export const META_KEYS = {
  username: "user_login",
  firstName: "first_name",
  lastName: "last_name",
  nickname: "nickname",
  url: "url",
  bio: "description",
  locale: "locale",
  adminColor: "admin_color",
  adminBarFront: "admin_bar_front",
} as const
export type MetaField = keyof typeof META_KEYS

export interface UserView {
  id: string
  username: string
  email: string
  displayName: string
  role: string
  firstName: string
  lastName: string
  nickname: string
  url: string
  bio: string
  locale: string
  adminColor: string
  adminBarFront: boolean
  createdAt: string
}

export interface UserListItem extends UserView {
  /** Published posts. */
  posts: number
}

export interface UserPage {
  items: UserListItem[]
  total: number
  page: number
  pages: number
  /** `all` plus one count per role that has users. */
  counts: Record<string, number>
}

export interface RoleInfo {
  name: string
  label: string
  level: number
}

export const roleName = z
  .string()
  .regex(/^[a-z0-9_-]+$/, msg("Choose a role."))
  .max(64)
export const userIdSchema = z.string().min(1).max(64)

export const userListSchema = z.object({
  role: roleName.optional(),
  s: z.string().trim().max(200).optional(),
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(100).default(20),
})
export type UserListInput = z.input<typeof userListSchema>

/** Meta rows of `ids`, by user id then meta key. */
async function metaOf(ctx: ServiceContext, ids: string[]) {
  const out = new Map<string, Record<string, unknown>>()
  if (ids.length === 0) return out
  const rows = await ctx.platform.db.client
    .select({ userId: userMeta.userId, key: userMeta.key, value: userMeta.value })
    .from(userMeta)
    .where(and(inArray(userMeta.userId, ids), inArray(userMeta.key, Object.values(META_KEYS))))
  for (const row of rows) out.set(row.userId, { ...out.get(row.userId), [row.key]: row.value })
  return out
}

function toView(row: User, meta: Record<string, unknown> = {}): UserView {
  const text = (field: MetaField) => {
    const value = meta[META_KEYS[field]]
    return typeof value === "string" ? value : ""
  }
  return {
    id: row.id,
    // Accounts made by sign-up have no login name; the email's local part stands in.
    username: text("username") || (row.email.split("@")[0] ?? row.email),
    email: row.email,
    displayName: row.name,
    role: row.role,
    firstName: text("firstName"),
    lastName: text("lastName"),
    nickname: text("nickname"),
    url: text("url"),
    bio: text("bio"),
    locale: text("locale"),
    adminColor: text("adminColor") || "default",
    adminBarFront: meta[META_KEYS.adminBarFront] !== false,
    createdAt: row.createdAt.toISOString(),
  }
}

/** One user without a capability check; callers check first. */
export async function loadUser(ctx: ServiceContext, id: string): Promise<UserView> {
  const [row] = await ctx.platform.db.client.select().from(user).where(eq(user.id, id))
  if (!row) throw notFound("User")
  return toView(row, (await metaOf(ctx, [id])).get(id))
}

/** Edit screen data: yourself always, others with `users:edit`. */
export async function getUser(ctx: ServiceContext, id: string): Promise<UserView> {
  if (ctx.user?.id !== id) requireCan(ctx, "users:edit")
  return loadUser(ctx, id)
}

/** Built-in roles plus `roles` rows (a row overrides a built-in), highest level first. */
export async function listRoles(ctx: ServiceContext): Promise<RoleInfo[]> {
  const byName = new Map<string, RoleInfo>(
    BUILTIN_ROLES.map((name) => [
      name,
      { name, label: name[0]?.toUpperCase() + name.slice(1), level: ROLE_LEVELS[name] ?? 10 },
    ]),
  )
  const rows = await ctx.platform.db.client.select().from(roles)
  for (const row of rows)
    byName.set(row.name, { name: row.name, label: row.label, level: row.level })
  return [...byName.values()].sort((a, b) => b.level - a.level || a.name.localeCompare(b.name))
}

/** Throws unless `role` exists and is not above the caller's own role. */
export async function assertGrantable(ctx: ServiceContext, role: string): Promise<void> {
  const catalogue = await listRoles(ctx)
  const target = catalogue.find((item) => item.name === role)
  if (!target) {
    throw new ServiceError(422, "VALIDATION_ERROR", msg("Invalid request"), {
      role: msg("Choose a role."),
    })
  }
  const own = catalogue.find((item) => item.name === ctx.user?.role)?.level ?? 0
  if (target.level > own) {
    throw new ServiceError(403, "FORBIDDEN", msg("You cannot grant a role above your own."))
  }
}

/** All Users: role tab, search on username, name and email, newest first. */
export async function listUsers(ctx: ServiceContext, input: UserListInput): Promise<UserPage> {
  requireCan(ctx, "users:list")
  const query = parseInput(userListSchema, input)
  const db = ctx.platform.db.client
  const filters = []
  if (query.role) filters.push(eq(user.role, query.role))
  if (query.s) {
    const pattern = escapeLike(query.s)
    const login = db
      .select()
      .from(userMeta)
      .where(
        and(
          eq(userMeta.userId, user.id),
          eq(userMeta.key, META_KEYS.username),
          sql`${userMeta.value} like ${pattern} escape '\\'`,
        ),
      )
    filters.push(
      or(
        sql`${user.name} like ${pattern} escape '\\'`,
        sql`${user.email} like ${pattern} escape '\\'`,
        exists(login),
      ),
    )
  }
  const where = and(...filters)
  const [totalRow] = await db.select({ total: count() }).from(user).where(where)
  const total = totalRow?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / query.perPage))
  const page = Math.min(query.page, pages)
  const rows = await db
    .select()
    .from(user)
    .where(where)
    .orderBy(desc(user.createdAt), desc(user.id))
    .limit(query.perPage)
    .offset((page - 1) * query.perPage)
  const ids = rows.map((row) => row.id)
  const meta = await metaOf(ctx, ids)
  const posts = ids.length
    ? await db
        .select({ authorId: entries.authorId, total: count() })
        .from(entries)
        .where(
          and(
            inArray(entries.authorId, ids),
            eq(entries.collection, "posts"),
            eq(entries.status, "published"),
            isNull(entries.deletedAt),
          ),
        )
        .groupBy(entries.authorId)
    : []
  const postCount = new Map(posts.map((row) => [row.authorId, row.total]))
  const byRole = await db.select({ role: user.role, total: count() }).from(user).groupBy(user.role)
  const counts: Record<string, number> = { all: 0 }
  for (const row of byRole) {
    counts[row.role] = row.total
    counts.all = (counts.all ?? 0) + row.total
  }
  const items = rows.map((row) => ({
    ...toView(row, meta.get(row.id)),
    posts: postCount.get(row.id) ?? 0,
  }))
  return { items, total, page, pages, counts }
}
