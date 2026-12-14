// Menu items (docs/06 §6.4): custom links and references to entries, terms and archives.
import { collections, entries, type MenuItem, menuItems, nowIso, terms, ulid } from "@wa/db"
import { and, eq, isNull } from "drizzle-orm"
import { z } from "zod"
import { msg } from "../msg.ts"
import { notFound, parseInput, requireCan, type ServiceContext, ServiceError } from "./context.ts"
import { loadMenu, MENU_CAPABILITY, touched } from "./menus.ts"

/** http(s), mailto, tel or a relative link; `javascript:` and every other scheme are refused. */
export const menuUrl = z
  .string()
  .trim()
  .min(1, msg("Enter a URL."))
  .max(2000)
  .refine(
    (url) =>
      !/[\p{Cc}\\]/u.test(url) &&
      (!/^[a-z][a-z0-9+.-]*:/i.test(url) || /^(https?|mailto|tel):/i.test(url)),
    msg("Use an http, https, mailto, tel or relative URL."),
  )

/** Space-separated Tailwind-like class tokens only (docs/08). */
const cssClasses = z
  .string()
  .trim()
  .max(500)
  .regex(
    /^(?:[a-z0-9:_\-/[\].%]+(?:\s+[a-z0-9:_\-/[\].%]+)*)?$/,
    msg("Use Tailwind class names only."),
  )

const itemFields = z.object({
  label: z.string().trim().max(200),
  titleAttr: z.string().trim().max(200),
  openInNewTab: z.boolean(),
  cssClasses,
  rel: z
    .string()
    .trim()
    .max(200)
    .regex(/^[a-z -]*$/, msg("Use space-separated link relationship words.")),
  description: z.string().trim().max(2000),
})

export const MENU_ITEM_KINDS = ["custom", "entry", "term", "archive"] as const

export const menuItemCreateSchema = itemFields.partial().extend({
  kind: z.enum(MENU_ITEM_KINDS),
  /** Entry id (`entry`), term id (`term`) or collection slug (`archive`). */
  ref: z.string().min(1).max(64).optional(),
  url: menuUrl.optional(),
  parentId: z.string().min(1).max(64).nullable().optional(),
})
export const menuItemUpdateSchema = itemFields.extend({ url: menuUrl }).partial().strict()

const missing = (field: string, message: string) =>
  new ServiceError(422, "VALIDATION_ERROR", msg("Invalid request"), { [field]: message })

type Target = Pick<MenuItem, "url" | "refGroup" | "collection" | "taxonomy" | "label">

/** Reference columns and the default label for a new item. */
async function itemTarget(
  ctx: ServiceContext,
  kind: (typeof MENU_ITEM_KINDS)[number],
  ref: string | undefined,
  url: string | undefined,
): Promise<Target> {
  const none = { url: null, refGroup: null, collection: null, taxonomy: null }
  if (kind === "custom") {
    if (!url) throw missing("url", msg("Enter a URL."))
    return { ...none, url, label: url }
  }
  if (!ref) throw missing("ref", msg("Choose what to link to."))
  const db = ctx.platform.db.client
  if (kind === "entry") {
    const [row] = await db
      .select()
      .from(entries)
      .where(and(eq(entries.id, ref), isNull(entries.deletedAt)))
    if (!row) throw notFound("Entry")
    const label = row.title || "(no title)"
    return { ...none, refGroup: row.translationGroup, collection: row.collection, label }
  }
  if (kind === "term") {
    const [row] = await db.select().from(terms).where(eq(terms.id, ref))
    if (!row) throw notFound("Term")
    return { ...none, refGroup: row.translationGroup, taxonomy: row.taxonomy, label: row.label }
  }
  const [row] = await db.select().from(collections).where(eq(collections.slug, ref))
  if (!row) throw notFound("Collection")
  return { ...none, collection: row.slug, label: row.label }
}

async function loadItem(ctx: ServiceContext, menuId: string, id: string): Promise<MenuItem> {
  const [row] = await ctx.platform.db.client
    .select()
    .from(menuItems)
    .where(and(eq(menuItems.id, id), eq(menuItems.menuId, menuId)))
  if (!row) throw notFound("Menu item")
  return row
}

/** Item columns from the detail fields; `openInNewTab` maps to `target`. */
function columns(data: Partial<z.infer<typeof itemFields>> & { url?: string }) {
  const { openInNewTab, ...rest } = data
  if (openInNewTab === undefined) return rest
  return { ...rest, target: openInNewTab ? "_blank" : null }
}

/** Appends an item at the end of the menu (under `parentId` when given). */
export async function addMenuItem(
  ctx: ServiceContext,
  menuId: string,
  input: z.input<typeof menuItemCreateSchema>,
): Promise<MenuItem> {
  requireCan(ctx, MENU_CAPABILITY)
  const { kind, ref, parentId, ...data } = parseInput(menuItemCreateSchema, input)
  await loadMenu(ctx, menuId)
  if (parentId) await loadItem(ctx, menuId, parentId)
  const target = await itemTarget(ctx, kind, ref, data.url)
  const db = ctx.platform.db.client
  const existing = await db
    .select({ sortOrder: menuItems.sortOrder })
    .from(menuItems)
    .where(eq(menuItems.menuId, menuId))
  const now = nowIso()
  const [row] = await db
    .insert(menuItems)
    .values({
      ...columns(data),
      ...target,
      id: ulid(),
      menuId,
      parentId: parentId ?? null,
      kind,
      label: data.label || target.label,
      sortOrder: Math.max(-1, ...existing.map((item) => item.sortOrder)) + 1,
      createdAt: now,
      updatedAt: now,
    })
    .returning()
  await touched(ctx)
  return row as MenuItem
}

export async function updateMenuItem(
  ctx: ServiceContext,
  menuId: string,
  id: string,
  input: z.input<typeof menuItemUpdateSchema>,
): Promise<MenuItem> {
  requireCan(ctx, MENU_CAPABILITY)
  const data = parseInput(menuItemUpdateSchema, input)
  const row = await loadItem(ctx, menuId, id)
  if (data.url !== undefined && row.kind !== "custom") {
    throw missing("url", msg("Only custom links have a URL."))
  }
  if (data.label === "") data.label = row.label
  const [saved] = await ctx.platform.db.client
    .update(menuItems)
    .set({ ...columns(data), updatedAt: nowIso() })
    .where(eq(menuItems.id, id))
    .returning()
  await touched(ctx)
  return saved as MenuItem
}

/** Removes one item; its children move up to its parent, like the classic menu editor. */
export async function deleteMenuItem(ctx: ServiceContext, menuId: string, id: string) {
  requireCan(ctx, MENU_CAPABILITY)
  const row = await loadItem(ctx, menuId, id)
  const db = ctx.platform.db.client
  // shortcut: `batch` exists on every driver we use but not on the shared base type.
  await (db as unknown as { batch(items: readonly unknown[]): Promise<unknown[]> }).batch([
    db.update(menuItems).set({ parentId: row.parentId }).where(eq(menuItems.parentId, id)),
    db.delete(menuItems).where(eq(menuItems.id, id)),
  ])
  await touched(ctx)
}
