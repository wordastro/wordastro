// Menu locations (docs/12 `menus`, docs/06 §6.4 Manage Locations) and the auto-add-pages setting.
import { type Entry, menuItems, menuLocations, menus, nowIso, ulid } from "@wa/db"
import { eq } from "drizzle-orm"
import { z } from "zod"
import { msg } from "../msg.ts"
import { parseInput, requireCan, type ServiceContext, ServiceError } from "./context.ts"
import { MENU_CAPABILITY, touched } from "./menus.ts"

/** Built-in locations; no theme declares more yet (docs/12 `menus`). */
export const MENU_LOCATIONS = [
  { location: "primary", label: msg("Primary Menu") },
  { location: "footer", label: msg("Footer Menu") },
] as const

const locale = z.string().min(2).max(35).default("en")
export const menuLocationsQuerySchema = z.object({ locale })
export const menuLocationsSchema = z.object({
  locale,
  /** Location → menu id; `null` leaves the location empty. */
  locations: z.partialRecord(
    z.enum(MENU_LOCATIONS.map((item) => item.location) as [string, ...string[]]),
    z.string().min(1).max(64).nullable(),
  ),
})

export interface MenuLocationView {
  location: string
  label: string
  menuId: string | null
}

export async function getMenuLocations(
  ctx: ServiceContext,
  input: z.input<typeof menuLocationsQuerySchema> = {},
): Promise<{ locale: string; locations: MenuLocationView[] }> {
  requireCan(ctx, MENU_CAPABILITY)
  const query = parseInput(menuLocationsQuerySchema, input)
  const rows = await ctx.platform.db.client
    .select()
    .from(menuLocations)
    .where(eq(menuLocations.locale, query.locale))
  const assigned = new Map(rows.map((row) => [row.location, row.menuId]))
  return {
    locale: query.locale,
    locations: MENU_LOCATIONS.map((item) => ({
      ...item,
      menuId: assigned.get(item.location) ?? null,
    })),
  }
}

/** Assigns menus to the given locations; other locations keep their menu. */
export async function setMenuLocations(
  ctx: ServiceContext,
  input: z.input<typeof menuLocationsSchema>,
) {
  requireCan(ctx, MENU_CAPABILITY)
  const data = parseInput(menuLocationsSchema, input)
  const db = ctx.platform.db.client
  const known = new Set((await db.select({ id: menus.id }).from(menus)).map((row) => row.id))
  const entries = Object.entries(data.locations)
  for (const [location, menuId] of entries) {
    if (menuId && !known.has(menuId)) {
      throw new ServiceError(422, "VALIDATION_ERROR", msg("Invalid request"), {
        [`locations.${location}`]: msg("Choose an existing menu."),
      })
    }
  }
  const now = nowIso()
  const writes = entries.map(([location, menuId]) =>
    db
      .insert(menuLocations)
      .values({ location, menuId, locale: data.locale, createdAt: now, updatedAt: now })
      .onConflictDoUpdate({
        target: [menuLocations.location, menuLocations.locale],
        set: { menuId, updatedAt: now },
      }),
  )
  // All locations save together or not at all; see `deleteMenuItem` for the cast.
  if (writes.length > 0) {
    await (db as unknown as { batch(items: readonly unknown[]): Promise<unknown[]> }).batch(writes)
  }
  await touched(ctx)
  return getMenuLocations(ctx, { locale: data.locale })
}

/**
 * After a page's first publish: a top-level page joins every menu of its locale with
 * "Automatically add new top-level pages" on. Runs as part of the publish, without a capability check.
 */
export async function autoAddPage(ctx: ServiceContext, page: Entry): Promise<void> {
  if (page.collection !== "pages" || page.parentId) return
  const db = ctx.platform.db.client
  const rows = await db.select().from(menus).where(eq(menus.locale, page.locale))
  const now = nowIso()
  for (const menu of rows.filter((row) => row.data?.auto_add_pages === true)) {
    const all = await db
      .select({ sortOrder: menuItems.sortOrder, kind: menuItems.kind, ref: menuItems.refGroup })
      .from(menuItems)
      .where(eq(menuItems.menuId, menu.id))
    if (all.some((item) => item.kind === "entry" && item.ref === page.translationGroup)) continue
    await db.insert(menuItems).values({
      id: ulid(),
      menuId: menu.id,
      kind: "entry",
      label: page.title || "(no title)",
      refGroup: page.translationGroup,
      collection: page.collection,
      sortOrder: Math.max(-1, ...all.map((item) => item.sortOrder)) + 1,
      createdAt: now,
      updatedAt: now,
    })
  }
  if (rows.length > 0) await touched(ctx)
}
