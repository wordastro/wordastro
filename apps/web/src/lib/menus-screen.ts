// Appearance → Menus screen (docs/06 §6.4): Edit Menus and Manage Locations, plain POST forms.
import {
  addMenuItem,
  createMenu,
  deleteMenu,
  deleteMenuItem,
  getMenu,
  getMenuLocations,
  listMenus,
  MENU_MOVES,
  type MenuDetail,
  type MenuLocationView,
  type MenuMove,
  type MenuView,
  moveMenuItem,
  ServiceError,
  saveMenuStructure,
  setMenuLocations,
  updateMenu,
  updateMenuItem,
} from "@wa/core"
import { msg } from "@wa/i18n"
import type { AstroGlobal } from "astro"
import { type AdminContext, requireAdmin } from "./admin"
import { type SourcePanel, sourcePanels } from "./menu-sources"

export const NAV_MENUS = "/wa-admin/nav-menus"

export interface Notice {
  kind: "success" | "error"
  message: string
}

export interface MenusScreen {
  admin: AdminContext
  tab: "edit" | "locations"
  menus: MenuView[]
  /** The menu being edited; `null` shows the create form. */
  menu: MenuDetail | null
  locations: MenuLocationView[]
  panels: SourcePanel[]
  notice: Notice | null
}

const DONE: Record<string, string> = {
  created: msg("Menu created."),
  deleted: msg("The menu has been deleted."),
  added: msg("Menu items added."),
  saved: msg("Menu saved."),
  locations: msg("Menu locations updated."),
}

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim()

/** Applies the item detail fields, settings and locations of the Save Menu form. */
async function saveMenuForm(admin: AdminContext, menu: MenuDetail, form: FormData) {
  const { ctx } = admin
  const label = text(form, "menu-name")
  await updateMenu(ctx, menu.id, { label, autoAddPages: form.get("auto-add-pages") === "1" })
  for (const item of menu.items) {
    const field = (name: string) => text(form, `${name}.${item.id}`)
    await updateMenuItem(ctx, menu.id, item.id, {
      label: field("label"),
      titleAttr: field("title"),
      openInNewTab: form.get(`blank.${item.id}`) === "1",
      cssClasses: field("classes"),
      rel: field("rel"),
      description: field("description"),
      ...(item.kind === "custom" ? { url: field("url") } : {}),
    })
  }
  const checked = new Set(form.getAll("location").map(String))
  const current = (await getMenuLocations(ctx)).locations
  const locations: Record<string, string | null> = {}
  for (const row of current) {
    if (checked.has(row.location)) locations[row.location] = menu.id
    else if (row.menuId === menu.id) locations[row.location] = null
  }
  await setMenuLocations(ctx, { locations })
  const [moveId, move] = text(form, "move").split(":")
  if (moveId && MENU_MOVES.includes(move as MenuMove)) {
    const list = menu.items.map(({ id, parentId }) => ({ id, parentId }))
    await saveMenuStructure(ctx, menu.id, { items: moveMenuItem(list, moveId, move as MenuMove) })
  }
  const remove = text(form, "remove")
  if (remove) await deleteMenuItem(ctx, menu.id, remove)
}

/** Handles one posted form; returns the query to redirect to. */
async function applyPost(admin: AdminContext, form: FormData, menuId: string): Promise<string> {
  const { ctx } = admin
  const action = text(form, "do")
  if (action === "create") {
    const created = await createMenu(ctx, { label: text(form, "menu-name") })
    return `menu=${created.id}&done=created`
  }
  if (action === "manage-locations") {
    const locations: Record<string, string | null> = {}
    for (const row of (await getMenuLocations(ctx)).locations) {
      locations[row.location] = text(form, `location.${row.location}`) || null
    }
    await setMenuLocations(ctx, { locations })
    return "action=locations&done=locations"
  }
  const menu = await getMenu(ctx, menuId)
  if (action === "delete") {
    await deleteMenu(ctx, menu.id)
    return "done=deleted"
  }
  if (action === "add") {
    const kind = text(form, "kind") as "custom" | "entry" | "term"
    if (kind === "custom") {
      await addMenuItem(ctx, menu.id, { kind, url: text(form, "url"), label: text(form, "label") })
    } else {
      const refs = form.getAll("ref").map(String)
      if (refs.length === 0)
        throw new ServiceError(422, "VALIDATION_ERROR", msg("Select an item to add"))
      for (const ref of refs) await addMenuItem(ctx, menu.id, { kind, ref })
    }
    return `menu=${menu.id}&done=added`
  }
  await saveMenuForm(admin, menu, form)
  return `menu=${menu.id}&done=saved`
}

/** Loads the screen, or returns the redirect to send instead (after a POST or without access). */
export async function loadMenusScreen(
  Astro: AstroGlobal,
  base: string = NAV_MENUS,
): Promise<MenusScreen | Response> {
  const admin = await requireAdmin(Astro, "menus:manage")
  if (admin instanceof Response) return admin
  const params = Astro.url.searchParams
  const tab = params.get("action") === "locations" ? "locations" : "edit"
  let notice: Notice | null = null
  if (Astro.request.method === "POST") {
    try {
      const query = await applyPost(admin, await Astro.request.formData(), params.get("menu") ?? "")
      return Astro.redirect(`${base}?${query}`, 303)
    } catch (error) {
      if (!(error instanceof ServiceError)) throw error
      notice = { kind: "error", message: Object.values(error.fields ?? {})[0] ?? error.message }
      Astro.response.status = error.status
    }
  }
  const done = DONE[params.get("done") ?? ""]
  if (done && !notice) notice = { kind: "success", message: done }

  const menus = await listMenus(admin.ctx)
  const wanted = params.get("menu")
  const chosen = wanted === "new" ? undefined : (menus.find((row) => row.id === wanted) ?? menus[0])
  const menu = chosen ? await getMenu(admin.ctx, chosen.id) : null
  const { locations } = await getMenuLocations(admin.ctx)
  const panels =
    menu && tab === "edit"
      ? await sourcePanels(admin.ctx, { key: params.get("source") ?? "", s: params.get("s") ?? "" })
      : []
  return { admin, tab, menus, menu, locations, panels, notice }
}

export interface ItemRow {
  item: MenuDetail["items"][number]
  depth: number
  /** Move buttons that apply: English label ids, `name` fills `{name}`. */
  moves: { move: MenuMove; label: string; name?: string }[]
}

/** Items in tree order with depth and the Move buttons each one offers. */
export function itemRows(items: MenuDetail["items"]): ItemRow[] {
  const walk = (parent: ItemRow["item"] | undefined, depth: number): ItemRow[] => {
    const siblings = items.filter((row) => row.parentId === (parent?.id ?? null))
    return siblings.flatMap((item, at) => {
      const previous = siblings[at - 1]
      const moves: ItemRow["moves"] = []
      if (previous) moves.push({ move: "up", label: msg("Up one") })
      if (at < siblings.length - 1) moves.push({ move: "down", label: msg("Down one") })
      if (previous) moves.push({ move: "under", label: msg("Under {name}"), name: previous.label })
      if (parent)
        moves.push({ move: "out", label: msg("Out from under {name}"), name: parent.label })
      if (at > 1) moves.push({ move: "top", label: msg("To the top") })
      return [{ item, depth, moves }, ...walk(item, depth + 1)]
    })
  }
  return walk(undefined, 0)
}

/** "Custom Link", "Page", "Category"… shown next to the item title (English, translated at render). */
export function itemType(item: ItemRow["item"], panels: SourcePanel[]): string {
  if (item.kind === "custom") return msg("Custom Link")
  if (item.kind === "archive") return msg("Archive")
  const key = item.kind === "entry" ? `entry:${item.collection}` : `term:${item.taxonomy}`
  return panels.find((panel) => panel.key === key)?.label ?? item.kind
}
