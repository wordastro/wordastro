// Core content every site starts with: Posts, Pages, Categories, Tags and the default category.
// Runs on every start after `migrate`; inserts only what is missing (insert-or-ignore), so user
// edits are never overwritten and concurrent starts are safe.
import type { Database } from "@wa/platform"
import { and, eq } from "drizzle-orm"
import {
  collections,
  menuItems,
  menuLocations,
  menus,
  options,
  taxonomies,
  terms,
} from "./schema/index.ts"
import { nowIso, ulid } from "./ulid.ts"

export const DEFAULT_CATEGORY_OPTION = "site:default_category"
/** Deterministic id so the sample navigation block can reference its menu directly. */
export const PRIMARY_MENU_ID = "primary"
const PRIMARY_ITEMS = [
  { key: "story", label: "Story", url: "/story/" },
  { key: "wholesale", label: "Wholesale", url: "/wholesale/" },
  { key: "shop", label: "Shop", url: "/shop/" },
  { key: "visit", label: "Visit", url: "/visit/" },
]

const COLLECTIONS = [
  {
    slug: "posts",
    label: "Posts",
    labelSingular: "Post",
    hierarchical: false,
    supports: ["title", "editor", "excerpt", "author", "comments", "revisions", "post-formats"],
    sortOrder: 0,
  },
  {
    slug: "pages",
    label: "Pages",
    labelSingular: "Page",
    hierarchical: true,
    supports: ["title", "editor", "author", "revisions", "page-attributes"],
    sortOrder: 1,
  },
]

const TAXONOMIES = [
  { name: "category", label: "Categories", labelSingular: "Category", hierarchical: true },
  { name: "post_tag", label: "Tags", labelSingular: "Tag", hierarchical: false },
]

export async function ensureCoreContent(db: Database): Promise<void> {
  const client = db.client
  const now = nowIso()
  const stamps = { createdAt: now, updatedAt: now }
  for (const item of COLLECTIONS) {
    await client
      .insert(collections)
      .values({ ...item, id: ulid(), source: "core", ...stamps })
      .onConflictDoNothing()
  }
  for (const item of TAXONOMIES) {
    await client
      .insert(taxonomies)
      .values({
        ...item,
        collections: ["posts"],
        translationGroup: item.name,
        source: "core",
        ...stamps,
      })
      .onConflictDoNothing()
  }
  await client
    .insert(menus)
    .values({
      id: PRIMARY_MENU_ID,
      name: "main-menu",
      label: "Main Menu",
      locale: "en",
      translationGroup: PRIMARY_MENU_ID,
      ...stamps,
    })
    .onConflictDoNothing()
  const [mainMenu] = await client
    .select({ id: menus.id })
    .from(menus)
    .where(eq(menus.id, PRIMARY_MENU_ID))
  if (mainMenu) {
    for (const [index, item] of PRIMARY_ITEMS.entries()) {
      await client
        .insert(menuItems)
        .values({
          id: `${PRIMARY_MENU_ID}-${item.key}`,
          menuId: mainMenu.id,
          kind: "custom",
          label: item.label,
          url: item.url,
          sortOrder: index,
          ...stamps,
        })
        .onConflictDoNothing()
    }
    await client
      .insert(menuLocations)
      .values({ location: "primary", menuId: mainMenu.id, locale: "en", ...stamps })
      .onConflictDoNothing()
  }
  const [stored] = await client
    .select()
    .from(options)
    .where(eq(options.key, DEFAULT_CATEGORY_OPTION))
  if (stored) return
  const id = ulid()
  await client
    .insert(terms)
    .values({
      id,
      taxonomy: "category",
      slug: "uncategorized",
      label: "Uncategorized",
      translationGroup: id,
      ...stamps,
    })
    .onConflictDoNothing()
  // A concurrent start may have won the insert; everyone stores the surviving term's id.
  const [term] = await client
    .select({ id: terms.id })
    .from(terms)
    .where(
      and(eq(terms.taxonomy, "category"), eq(terms.slug, "uncategorized"), eq(terms.locale, "en")),
    )
  if (!term) return
  await client
    .insert(options)
    .values({ key: DEFAULT_CATEGORY_OPTION, value: term.id, autoload: true })
    .onConflictDoNothing()
}
