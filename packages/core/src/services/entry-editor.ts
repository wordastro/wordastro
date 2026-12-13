// Side panel data of the admin edit screen (docs/06 §3.2) beyond the entry row.
import { revisions, user } from "@wa/db"
import { asc, count, eq, inArray } from "drizzle-orm"
import { ROLE_CAPABILITIES } from "../auth/capabilities.ts"
import { notFound, requireCan, type ServiceContext } from "./context.ts"
import { canRead, loadEntry } from "./entry-access.ts"

export async function countRevisions(ctx: ServiceContext, entryId: string): Promise<number> {
  requireCan(ctx, "content:read")
  const row = await loadEntry(ctx, entryId)
  if (!canRead(ctx, row)) throw notFound("Entry")
  const [result] = await ctx.platform.db.client
    .select({ total: count() })
    .from(revisions)
    .where(eq(revisions.entryId, entryId))
  return result?.total ?? 0
}

/**
 * Users who can write entries, for the author select; needs `edit_others`.
 * shortcut: built-in roles only; custom roles from the `roles` table join when the Users screen lands.
 */
export async function listAuthors(ctx: ServiceContext): Promise<{ id: string; name: string }[]> {
  requireCan(ctx, "content:edit_others")
  const roles = Object.entries(ROLE_CAPABILITIES)
    .filter(([, caps]) => caps.includes("content:edit_own"))
    .map(([role]) => role)
  return ctx.platform.db.client
    .select({ id: user.id, name: user.name })
    .from(user)
    .where(inArray(user.role, roles))
    .orderBy(asc(user.name))
}
