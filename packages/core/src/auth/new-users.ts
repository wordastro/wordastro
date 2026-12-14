import { options, user } from "@wa/db/schema"
import type { Platform } from "@wa/platform"
import { APIError } from "better-auth/api"
import { and, count, eq, sql } from "drizzle-orm"
import { msg } from "../msg.ts"

/** Transient role of a user created while the site had no users; it carries no capabilities. */
const FIRST_USER_CANDIDATE = "wa:first-user-candidate"

async function readOption(platform: Platform, key: string): Promise<unknown> {
  const rows = await platform.db.client
    .select({ value: options.value })
    .from(options)
    .where(eq(options.key, key))
  return rows[0]?.value
}

function registrationClosed(): APIError {
  return new APIError("FORBIDDEN", {
    message: msg("Registration is closed"),
    code: "REGISTRATION_CLOSED",
  })
}

async function defaultRole(platform: Platform): Promise<string> {
  const role = await readOption(platform, "site:default_role")
  return typeof role === "string" && role.length > 0 ? role : "subscriber"
}

/**
 * Before insert: with no users yet the newcomer becomes a first-user candidate;
 * otherwise registration must be open (`site:users_can_register`) and the user
 * gets `site:default_role` (docs/04 §2-§3).
 */
export async function roleBeforeCreate(platform: Platform): Promise<string> {
  const [row] = await platform.db.client.select({ total: count() }).from(user)
  if ((row?.total ?? 0) === 0) return FIRST_USER_CANDIDATE
  if ((await readOption(platform, "site:users_can_register")) !== true) throw registrationClosed()
  return defaultRole(platform)
}

/**
 * After insert: a candidate is promoted by one conditional UPDATE, which SQLite
 * and D1 run atomically, so concurrent first sign-ups get exactly one
 * administrator. A losing candidate is an ordinary registration: it gets the
 * default role, or is removed again when registration is closed.
 */
export async function settleFirstUser(
  platform: Platform,
  id: string,
  role: unknown,
): Promise<void> {
  if (role !== FIRST_USER_CANDIDATE) return
  const db = platform.db.client
  const promoted = await db
    .update(user)
    .set({ role: "administrator" })
    .where(
      and(
        eq(user.id, id),
        eq(user.role, FIRST_USER_CANDIDATE),
        sql`not exists (select 1 from "user" as "admin" where "admin"."role" = 'administrator')`,
      ),
    )
    .returning({ id: user.id })
  if (promoted.length > 0) return
  if ((await readOption(platform, "site:users_can_register")) === true) {
    await db
      .update(user)
      .set({ role: await defaultRole(platform) })
      .where(eq(user.id, id))
    return
  }
  await db.delete(user).where(eq(user.id, id))
  throw registrationClosed()
}

/** Sign-in creates a session; a disabled account never gets one. */
export async function assertUserEnabled(platform: Platform, userId: string): Promise<void> {
  const [row] = await platform.db.client
    .select({ disabled: user.disabled })
    .from(user)
    .where(eq(user.id, userId))
  if (row?.disabled) {
    throw new APIError("FORBIDDEN", {
      message: msg("Account is disabled"),
      code: "ACCOUNT_DISABLED",
    })
  }
}
