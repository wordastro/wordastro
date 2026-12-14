// Navigation menus (docs/06 §6.4, docs/03 `menus`): menus, their settings and the item tree.
import { type Menu, type MenuItem, menuItems, menuLocations, menus, nowIso, ulid } from "@wa/db"
import { asc, eq } from "drizzle-orm"
import { z } from "zod"
import { msg } from "../msg.ts"
import {
  invalidate,
  isUniqueViolation,
  notFound,
  parseInput,
  requireCan,
  type ServiceContext,
  ServiceError,
} from "./context.ts"
import { slugify } from "./entry-input.ts"
import { checkStructure } from "./menu-structure.ts"

export const MENU_CAPABILITY = "menus:manage"

const menuName = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(200)
export const menuCreateSchema = z.object({
  label: z.string().trim().min(1, msg("Enter a menu name.")).max(200),
  name: menuName.optional(),
  locale: z.string().min(2).max(35).optional(),
})
export const menuUpdateSchema = z
  .object({ label: menuCreateSchema.shape.label, name: menuName, autoAddPages: z.boolean() })
  .partial()
  .strict()
export const menuStructureSchema = z.object({
  items: z
    .array(z.object({ id: z.string().min(1).max(64), parentId: z.string().max(64).nullable() }))
    .max(1000),
})

export type MenuView = Menu & { autoAddPages: boolean }
export type MenuDetail = MenuView & { items: MenuItem[] }

const view = (row: Menu): MenuView => ({ ...row, autoAddPages: row.data?.auto_add_pages === true })
export const touched = (ctx: ServiceContext) => invalidate(ctx, ["wa:menus"])
const nameTaken = () =>
  new ServiceError(409, "SLUG_CONFLICT", msg("A menu with this name already exists"))

export async function loadMenu(ctx: ServiceContext, id: string): Promise<Menu> {
  const [row] = await ctx.platform.db.client.select().from(menus).where(eq(menus.id, id))
  if (!row) throw notFound("Menu")
  return row
}

export async function listMenus(ctx: ServiceContext): Promise<MenuView[]> {
  requireCan(ctx, MENU_CAPABILITY)
  const rows = await ctx.platform.db.client.select().from(menus).orderBy(asc(menus.label))
  return rows.map(view)
}

export async function getMenu(ctx: ServiceContext, id: string): Promise<MenuDetail> {
  requireCan(ctx, MENU_CAPABILITY)
  const row = await loadMenu(ctx, id)
  const items = await ctx.platform.db.client
    .select()
    .from(menuItems)
    .where(eq(menuItems.menuId, id))
    .orderBy(asc(menuItems.sortOrder))
  return { ...view(row), items }
}

export async function createMenu(
  ctx: ServiceContext,
  input: z.input<typeof menuCreateSchema>,
): Promise<MenuView> {
  requireCan(ctx, MENU_CAPABILITY)
  const data = parseInput(menuCreateSchema, input)
  const id = ulid()
  const now = nowIso()
  try {
    const [row] = await ctx.platform.db.client
      .insert(menus)
      .values({
        id,
        name: data.name ?? (slugify(data.label) || id.toLowerCase()),
        label: data.label,
        locale: data.locale ?? "en",
        translationGroup: id,
        createdAt: now,
        updatedAt: now,
      })
      .returning()
    return view(row as Menu)
  } catch (error) {
    if (isUniqueViolation(error)) throw nameTaken()
    throw error
  }
}

export async function updateMenu(
  ctx: ServiceContext,
  id: string,
  input: z.input<typeof menuUpdateSchema>,
): Promise<MenuView> {
  requireCan(ctx, MENU_CAPABILITY)
  const { autoAddPages, ...data } = parseInput(menuUpdateSchema, input)
  const row = await loadMenu(ctx, id)
  const settings =
    autoAddPages === undefined ? {} : { data: { ...row.data, auto_add_pages: autoAddPages } }
  try {
    const [saved] = await ctx.platform.db.client
      .update(menus)
      .set({ ...data, ...settings, updatedAt: nowIso() })
      .where(eq(menus.id, id))
      .returning()
    await touched(ctx)
    return view(saved as Menu)
  } catch (error) {
    if (isUniqueViolation(error)) throw nameTaken()
    throw error
  }
}

export async function deleteMenu(ctx: ServiceContext, id: string): Promise<void> {
  requireCan(ctx, MENU_CAPABILITY)
  await loadMenu(ctx, id)
  const db = ctx.platform.db.client
  // Explicit, because foreign keys may be off on some connections.
  await (db as unknown as { batch(items: readonly unknown[]): Promise<unknown[]> }).batch([
    db.update(menuLocations).set({ menuId: null }).where(eq(menuLocations.menuId, id)),
    db.update(menuItems).set({ parentId: null }).where(eq(menuItems.menuId, id)),
    db.delete(menuItems).where(eq(menuItems.menuId, id)),
    db.delete(menus).where(eq(menus.id, id)),
  ])
  await touched(ctx)
}

/** Saves order and parents of every item at once; nothing changes when one rule fails. */
export async function saveMenuStructure(
  ctx: ServiceContext,
  menuId: string,
  input: z.input<typeof menuStructureSchema>,
): Promise<MenuDetail> {
  requireCan(ctx, MENU_CAPABILITY)
  const { items } = parseInput(menuStructureSchema, input)
  await loadMenu(ctx, menuId)
  const db = ctx.platform.db.client
  const known = await db
    .select({ id: menuItems.id })
    .from(menuItems)
    .where(eq(menuItems.menuId, menuId))
  checkStructure(items, new Set(known.map((row) => row.id)))
  if (items.length > 0) {
    const now = nowIso()
    await (db as unknown as { batch(items: readonly unknown[]): Promise<unknown[]> }).batch(
      items.map((item, index) =>
        db
          .update(menuItems)
          .set({ parentId: item.parentId, sortOrder: index, updatedAt: now })
          .where(eq(menuItems.id, item.id)),
      ),
    )
  }
  await touched(ctx)
  return getMenu(ctx, menuId)
}
