// Site menus (docs/12 `<WaMenu>`, `getMenu()`): the menu at a location as a tree with final links.
import {
  entries,
  type MenuItem,
  menuItems,
  menuLocations,
  menus,
  type Taxonomy,
  taxonomies,
  terms,
} from "@wa/db"
import { and, asc, eq, inArray, isNull } from "drizzle-orm"
import { loadPermalinkConfig, type PermalinkConfig } from "./permalink.ts"
import { permalinkOf } from "./query.ts"
import { contentPlatform } from "./runtime.ts"

export interface WaMenuItem {
  id: string
  label: string
  href: string
  /** `_blank` when the item opens in a new tab. */
  target: string | null
  titleAttr: string | null
  rel: string | null
  cssClasses: string | null
  description: string | null
  children: WaMenuItem[]
}

export interface WaMenu {
  name: string
  label: string
  items: WaMenuItem[]
}

const slashed = (config: PermalinkConfig, path: string) =>
  config.trailingSlash && path !== "/" ? `${path}/` : path

// shortcut: no taxonomy or archive routing exists yet; these follow the classic URL shapes.
const termBase = (taxonomy: Taxonomy | undefined, name: string) =>
  taxonomy?.rewriteSlug ?? (name === "post_tag" ? "tag" : name)
const archivePath = (collection: string) =>
  collection === "posts" || collection === "post" ? "/" : `/${collection}`

async function menuItemsFor(
  platform: Awaited<ReturnType<typeof contentPlatform>>,
  menu: typeof menus.$inferSelect,
  locale: string,
): Promise<WaMenu> {
  const db = platform.db.client
  const rows = await db
    .select()
    .from(menuItems)
    .where(eq(menuItems.menuId, menu.id))
    .orderBy(asc(menuItems.sortOrder))
  const groups = (kind: string) =>
    rows.filter((row) => row.kind === kind).map((row) => row.refGroup ?? "")
  const entryGroups = groups("entry")
  const termGroups = groups("term")
  const config = await loadPermalinkConfig(platform)
  const live = entryGroups.length
    ? await db
        .select()
        .from(entries)
        .where(
          and(
            inArray(entries.translationGroup, entryGroups),
            eq(entries.status, "published"),
            isNull(entries.deletedAt),
          ),
        )
    : []
  const termRows = termGroups.length
    ? await db.select().from(terms).where(inArray(terms.translationGroup, termGroups))
    : []
  const taxonomyRows = await db.select().from(taxonomies)

  /** The menu's locale first, then any translation of the same group. */
  const pick = <T extends { translationGroup: string; locale: string }>(list: T[], group: string) =>
    list.find((row) => row.translationGroup === group && row.locale === locale) ??
    list.find((row) => row.translationGroup === group)

  function href(row: MenuItem): string | null {
    if (row.kind === "custom") return row.url
    if (row.kind === "archive")
      return row.collection ? slashed(config, archivePath(row.collection)) : null
    if (row.kind === "entry") {
      const entry = pick(live, row.refGroup ?? "")
      return entry ? permalinkOf(config, entry) : null
    }
    const term = pick(termRows, row.refGroup ?? "")
    if (!term) return null
    const taxonomy = taxonomyRows.find((item) => item.name === term.taxonomy)
    return slashed(config, `/${termBase(taxonomy, term.taxonomy)}/${term.slug}`)
  }

  function tree(parentId: string | null): WaMenuItem[] {
    return rows
      .filter((row) => row.parentId === parentId)
      .flatMap((row) => {
        const link = href(row)
        if (link === null) return []
        const { id, label, target, titleAttr, rel, cssClasses, description } = row
        return [
          {
            id,
            label,
            href: link,
            target,
            titleAttr,
            rel,
            cssClasses,
            description,
            children: tree(id),
          },
        ]
      })
  }
  return { name: menu.name, label: menu.label, items: tree(null) }
}

async function assignedMenu(
  platform: Awaited<ReturnType<typeof contentPlatform>>,
  location: string,
  locale: string,
): Promise<typeof menus.$inferSelect | null> {
  const [assigned] = await platform.db.client
    .select({ menu: menus })
    .from(menuLocations)
    .innerJoin(menus, eq(menus.id, menuLocations.menuId))
    .where(and(eq(menuLocations.location, location), eq(menuLocations.locale, locale)))
  return assigned?.menu ?? null
}

/**
 * The menu assigned to `location` for `locale`, or `null`. Items whose entry or term is
 * unpublished, trashed or gone are left out together with their children.
 */
export async function resolveMenu(location: string, locale = "en"): Promise<WaMenu | null> {
  const platform = await contentPlatform()
  const menu = await assignedMenu(platform, location, locale)
  return menu ? menuItemsFor(platform, menu, locale) : null
}

/** Resolves a menu by location first, then by menu id (navigation block's `menuRef`). */
export async function resolveMenuRef(ref: string, locale = "en"): Promise<WaMenu | null> {
  const platform = await contentPlatform()
  const assigned = await assignedMenu(platform, ref, locale)
  if (assigned) return menuItemsFor(platform, assigned, locale)
  const [menu] = await platform.db.client.select().from(menus).where(eq(menus.id, ref))
  return menu ? menuItemsFor(platform, menu, locale) : null
}
