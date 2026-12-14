import { options } from "@wa/db"
import { inArray, like } from "drizzle-orm"
import { z } from "zod"
import { invalidate, parseInput, requireCan, type ServiceContext } from "./context.ts"
import { optionsPatchSchema } from "./settings.ts"

/** Settings keys are namespaced `site:*` (docs/03 §9); values come from the shared settings schema. */
const siteKey = z.string().regex(/^site:[a-z0-9_-]+$/)

export { optionsPatchSchema }

/** Reads site settings; options may hold secrets, so reading needs `settings:manage` too. */
export async function getOptions(
  ctx: ServiceContext,
  keys: string[],
): Promise<Record<string, unknown>> {
  requireCan(ctx, "settings:manage")
  const wanted = parseInput(z.array(siteKey).max(200), keys)
  if (wanted.length === 0) return {}
  const rows = await ctx.platform.db.client
    .select()
    .from(options)
    .where(inArray(options.key, wanted))
  return Object.fromEntries(rows.map((row) => [row.key, row.value]))
}

/** Every `site:*` setting; same capability as `getOptions`. */
export async function listSiteOptions(ctx: ServiceContext): Promise<Record<string, unknown>> {
  requireCan(ctx, "settings:manage")
  const rows = await ctx.platform.db.client
    .select()
    .from(options)
    .where(like(options.key, "site:%"))
  return Object.fromEntries(rows.map((row) => [row.key, row.value]))
}

/** Upserts settings and purges the `wa:options` tag once. */
export async function setOptions(
  ctx: ServiceContext,
  values: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  requireCan(ctx, "settings:manage")
  const data = parseInput(optionsPatchSchema, values)
  const db = ctx.platform.db.client
  for (const [key, value] of Object.entries(data)) {
    await db
      .insert(options)
      .values({ key, value, autoload: true })
      .onConflictDoUpdate({ target: options.key, set: { value } })
  }
  await invalidate(ctx, ["wa:options"])
  return getOptions(ctx, Object.keys(data))
}
