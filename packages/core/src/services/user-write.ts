// Add User, Edit User and Profile writes (docs/06 §9, docs/04 §6).
import { account, nowIso, ulid, user, userMeta } from "@wa/db"
import { hashPassword } from "better-auth/crypto"
import { and, eq, ne, sql } from "drizzle-orm"
import { z } from "zod"
import { msg } from "../msg.ts"
import {
  isUniqueViolation,
  parseInput,
  requireCan,
  type ServiceContext,
  ServiceError,
} from "./context.ts"
import { changeUserRoles } from "./user-admin.ts"
import { PASSWORD_MAX_LENGTH, passwordProblem } from "./user-password.ts"
import {
  ADMIN_COLORS,
  assertGrantable,
  loadUser,
  META_KEYS,
  type MetaField,
  roleName,
  type UserView,
} from "./users.ts"

const line = z.string().trim().max(100)
const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email(msg("Enter a valid email address.")))
const website = z.union([z.literal(""), z.url({ protocol: /^https?$/ }).max(500)])
const locale = z.union([z.literal(""), z.string().regex(/^[a-z]{2,3}(?:[_-][A-Za-z0-9]{2,8})*$/)])

const profileFields = {
  firstName: line,
  lastName: line,
  nickname: line,
  displayName: z.string().trim().min(1, msg("Enter a display name.")).max(200),
  email,
  url: website,
  bio: z.string().trim().max(5000),
  locale,
  adminColor: z.enum(ADMIN_COLORS),
  adminBarFront: z.boolean(),
}

export const profileSchema = z.object(profileFields).partial().strict()
export const userUpdateSchema = z
  .object({ ...profileFields, role: roleName })
  .partial()
  .strict()
export const userCreateSchema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, msg("Enter a username."))
    .max(60)
    .regex(/^[a-z0-9._@-]+$/, msg("Use only letters, numbers, and . _ - @.")),
  email,
  firstName: line.default(""),
  lastName: line.default(""),
  url: website.default(""),
  locale: locale.default(""),
  password: z.string().max(PASSWORD_MAX_LENGTH),
  role: roleName,
})

export type ProfileInput = z.input<typeof profileSchema>
export type UserUpdateInput = z.input<typeof userUpdateSchema>
export type UserCreateInput = z.input<typeof userCreateSchema>

const conflict = (field: string, message: string) =>
  new ServiceError(409, `${field.toUpperCase()}_TAKEN`, message, { [field]: message })
const emailTaken = () => conflict("email", msg("This email address is already registered."))
const usernameConflict = () => conflict("username", msg("This username is already taken."))

/** Every message in the cause chain; the driver nests the SQLite error differently per platform. */
function uniqueMessage(error: unknown): string {
  let text = ""
  for (let current = error; current; current = (current as { cause?: unknown }).cause) {
    if (current instanceof Error) text += ` ${current.message}`
  }
  return text
}

function metaRows(id: string, values: Partial<Record<MetaField, unknown>>) {
  const now = nowIso()
  return Object.entries(values)
    .filter(([, value]) => value !== undefined)
    .map(([field, value]) => ({
      userId: id,
      key: META_KEYS[field as MetaField],
      value,
      createdAt: now,
      updatedAt: now,
    }))
}

async function usernameTaken(ctx: ServiceContext, username: string): Promise<boolean> {
  const rows = await ctx.platform.db.client
    .select({ userId: userMeta.userId })
    .from(userMeta)
    .where(and(eq(userMeta.key, META_KEYS.username), eq(userMeta.value, username)))
  return rows.length > 0
}

/** Add User: a credential account the admin sets up; open registration is not needed. */
export async function createUser(ctx: ServiceContext, input: UserCreateInput): Promise<UserView> {
  requireCan(ctx, "users:create")
  const { password, role, email: address, ...data } = parseInput(userCreateSchema, input)
  await assertGrantable(ctx, role)
  const problem = passwordProblem(password, [data.username, address])
  if (problem) throw new ServiceError(422, "VALIDATION_ERROR", problem, { password: problem })
  const db = ctx.platform.db.client
  const [sameEmail] = await db.select({ id: user.id }).from(user).where(eq(user.email, address))
  if (sameEmail) throw emailTaken()
  // Fast path for a clear message; the unique index on `user_login` settles concurrent adds.
  if (await usernameTaken(ctx, data.username)) throw usernameConflict()
  const id = ulid()
  const now = new Date()
  const name = [data.firstName, data.lastName].filter(Boolean).join(" ") || data.username
  const hash = await hashPassword(password)
  try {
    await (db as unknown as { batch(items: readonly unknown[]): Promise<unknown[]> }).batch([
      db.insert(user).values({ id, name, email: address, role, createdAt: now, updatedAt: now }),
      db.insert(account).values({
        id: ulid(),
        accountId: id,
        providerId: "credential",
        userId: id,
        password: hash,
        createdAt: now,
        updatedAt: now,
      }),
      db.insert(userMeta).values(metaRows(id, data)),
    ])
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw uniqueMessage(error).includes("user_meta.value") ? usernameConflict() : emailTaken()
    }
    throw error
  }
  return loadUser(ctx, id)
}

/** Writes profile fields of `id`; the caller has already been authorised. */
async function saveProfile(ctx: ServiceContext, id: string, input: ProfileInput) {
  const current = await loadUser(ctx, id)
  const { displayName, email: newEmail, ...meta } = input
  const db = ctx.platform.db.client
  const emailChanged = newEmail !== undefined && newEmail !== current.email
  if (emailChanged) {
    const [other] = await db
      .select({ id: user.id })
      .from(user)
      .where(and(eq(user.email, newEmail), ne(user.id, id)))
    if (other) throw emailTaken()
  }
  // shortcut: a changed email is saved at once and marked unverified; Better Auth's
  // change-email confirmation needs a mail flow that is not configured here.
  const fields = {
    ...(displayName === undefined ? {} : { name: displayName }),
    ...(emailChanged ? { email: newEmail, emailVerified: false } : {}),
  }
  const rows = metaRows(id, meta)
  try {
    const writes: unknown[] = []
    if (Object.keys(fields).length > 0) {
      writes.push(
        db
          .update(user)
          .set({ ...fields, updatedAt: new Date() })
          .where(eq(user.id, id)),
      )
    }
    if (rows.length > 0) {
      writes.push(
        db
          .insert(userMeta)
          .values(rows)
          .onConflictDoUpdate({
            target: [userMeta.userId, userMeta.key],
            set: { value: sql`excluded.value`, updatedAt: sql`excluded.updated_at` },
          }),
      )
    }
    if (writes.length > 0) {
      await (db as unknown as { batch(items: readonly unknown[]): Promise<unknown[]> }).batch(
        writes,
      )
    }
  } catch (error) {
    if (isUniqueViolation(error)) throw emailTaken()
    throw error
  }
  return loadUser(ctx, id)
}

/** The caller's own profile (any signed-in role). */
export async function getProfile(ctx: ServiceContext): Promise<UserView> {
  if (!ctx.user) throw new ServiceError(401, "UNAUTHENTICATED", msg("Sign in required"))
  return loadUser(ctx, ctx.user.id)
}

export async function updateProfile(ctx: ServiceContext, input: ProfileInput): Promise<UserView> {
  if (!ctx.user) throw new ServiceError(401, "UNAUTHENTICATED", msg("Sign in required"))
  return saveProfile(ctx, ctx.user.id, parseInput(profileSchema, input))
}

/** Edit User: profile fields with `users:edit`, a role change with `users:promote`. */
export async function updateUser(
  ctx: ServiceContext,
  id: string,
  input: UserUpdateInput,
): Promise<UserView> {
  requireCan(ctx, "users:edit")
  const { role, ...profile } = parseInput(userUpdateSchema, input)
  const current = await loadUser(ctx, id)
  if (role !== undefined && role !== current.role) {
    await changeUserRoles(ctx, { ids: [id], role })
  }
  return saveProfile(ctx, id, profile)
}
