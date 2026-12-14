// Inputs for the admin UI language (docs/01 §8): the user's `locale` meta and `site:locale`.
// No capability check: the values only pick the admin language and are not shown.
import { options, userMeta } from "@wa/db"
import { and, eq } from "drizzle-orm"
import type { ServiceContext } from "./context.ts"

export interface AdminLocalePrefs {
  /** The user's `locale` meta; empty means "site default". */
  user: string
  /** The site language (`site:locale`). */
  site: string
}

export async function getAdminLocalePrefs(
  ctx: Pick<ServiceContext, "platform">,
  userId?: string,
): Promise<AdminLocalePrefs> {
  const db = ctx.platform.db.client
  const [site] = await db.select().from(options).where(eq(options.key, "site:locale"))
  const [meta] = userId
    ? await db
        .select()
        .from(userMeta)
        .where(and(eq(userMeta.userId, userId), eq(userMeta.key, "locale")))
    : []
  const text = (value: unknown) => (typeof value === "string" ? value : "")
  return { user: text(meta?.value), site: text(site?.value) }
}
