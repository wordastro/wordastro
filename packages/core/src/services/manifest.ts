import { collections, options, type Taxonomy, taxonomies } from "@wa/db"
import { asc, eq } from "drizzle-orm"
import { can } from "../auth/capabilities.ts"
import { msg } from "../msg.ts"
import { pendingCommentCount } from "./comments.ts"
import { type ServiceContext, ServiceError } from "./context.ts"

/** One admin menu entry; `icon` is an `@wa/icons` export name. */
export interface MenuItem {
  id: string
  label: string
  href: string
  icon?: string
  /** Count bubble next to the label, e.g. pending comments. */
  badge?: number
  children?: MenuItem[]
}

export interface ManifestUser {
  id: string
  name: string
  email: string
  role: string
}

export interface AdminManifest {
  siteName: string
  user: ManifestUser
  menu: MenuItem[]
  /** Admin bar "+ New" entries. */
  newItems: MenuItem[]
}

/** Menu definition before filtering; a parent without `capability` shows when a child does. */
interface MenuDef extends Omit<MenuItem, "children"> {
  capability?: string
  children?: MenuDef[]
}

/** Signed-in users who may open `/wa-admin` (closest existing capability to `admin:access`). */
export const ADMIN_ACCESS_CAPABILITY = "content:read_drafts"

const DEFAULT_SITE_NAME = "WordAstro"

function contentMenu(
  slug: string,
  label: string,
  singular: string,
  icon: string,
  attached: Taxonomy[] = [],
): MenuDef {
  const base = slug === "posts" || slug === "pages" ? `/wa-admin/${slug}` : `/wa-admin/c/${slug}`
  return {
    id: slug,
    label,
    href: base,
    icon,
    capability: ADMIN_ACCESS_CAPABILITY,
    children: [
      { id: `${slug}-all`, label: `All ${label}`, href: base, capability: ADMIN_ACCESS_CAPABILITY },
      {
        id: `${slug}-new`,
        label: `Add New ${singular}`,
        href: `${base}/new`,
        capability: "content:create",
      },
      // Each attached taxonomy gets its terms screen under the collection (docs/06 §3.3).
      ...attached.map((taxonomy) => ({
        id: `${slug}-taxonomy-${taxonomy.name}`,
        label: taxonomy.label,
        href: `/wa-admin/taxonomy/${taxonomy.name}`,
        capability: "taxonomies:manage",
      })),
    ],
  }
}

const coreTail: MenuDef[] = [
  {
    id: "media",
    label: "Media",
    href: "/wa-admin/media",
    icon: "Image",
    capability: "media:upload",
    children: [
      {
        id: "media-library",
        label: "Library",
        href: "/wa-admin/media",
        capability: "media:upload",
      },
      {
        id: "media-new",
        label: "Add Media File",
        href: "/wa-admin/media/new",
        capability: "media:upload",
      },
      {
        id: "media-optimization",
        label: "Optimization",
        href: "/wa-admin/media/optimization",
        capability: "settings:manage",
      },
    ],
  },
  {
    id: "custom-fields",
    label: "Custom Fields",
    href: "/wa-admin/custom-fields/field-groups",
    icon: "Table",
    capability: "schema:manage",
    children: [
      {
        id: "field-groups",
        label: "Field Groups",
        href: "/wa-admin/custom-fields/field-groups",
        capability: "schema:manage",
      },
    ],
  },
  {
    id: "comments",
    label: "Comments",
    href: "/wa-admin/comments",
    icon: "MessageSquare",
    capability: "comments:moderate",
  },
  {
    id: "appearance",
    label: "Appearance",
    href: "/wa-admin/appearance/editor",
    icon: "Palette",
    children: [
      {
        id: "themes",
        label: "Themes",
        href: "/wa-admin/appearance/themes",
        capability: "themes:manage",
      },
      {
        id: "widgets",
        label: "Widgets",
        href: "/wa-admin/appearance/widgets",
        capability: "widgets:manage",
      },
      {
        id: "editor",
        label: "Editor",
        href: "/wa-admin/appearance/editor",
        capability: "theme:edit_styles",
      },
      {
        id: "styles",
        label: "Styles",
        href: "/wa-admin/appearance/styles",
        capability: "theme:edit_styles",
      },
      {
        id: "fonts",
        label: "Fonts",
        href: "/wa-admin/appearance/fonts",
        capability: "theme:edit_styles",
      },
      {
        id: "ai-builder",
        label: "AI Builder",
        href: "/wa-admin/appearance/ai-builder",
        capability: "ai:build",
      },
      {
        id: "patterns",
        label: "Patterns",
        href: "/wa-admin/appearance/patterns",
        capability: "patterns:manage",
      },
      {
        id: "menus",
        label: "Menus",
        href: "/wa-admin/nav-menus",
        capability: "menus:manage",
      },
    ],
  },
  {
    id: "users",
    label: "Users",
    href: "/wa-admin/users",
    icon: "Users",
    capability: "users:list",
    children: [
      { id: "users-all", label: "All Users", href: "/wa-admin/users", capability: "users:list" },
      {
        id: "users-new",
        label: "Add New User",
        href: "/wa-admin/users/new",
        capability: "users:create",
      },
      { id: "profile", label: "Profile", href: "/wa-admin/profile" },
    ],
  },
  {
    id: "tools",
    label: "Tools",
    href: "/wa-admin/tools",
    icon: "Wrench",
    children: [
      {
        id: "tools-ai-access",
        label: "AI Access",
        href: "/wa-admin/tools/ai-access",
        capability: "ai:use",
      },
      {
        id: "tools-available",
        label: "Available Tools",
        href: "/wa-admin/tools",
        capability: "settings:manage",
      },
      {
        id: "tools-import",
        label: "Import",
        href: "/wa-admin/tools/import",
        capability: "tools:import",
      },
      {
        id: "tools-export",
        label: "Export",
        href: "/wa-admin/tools/export",
        capability: "tools:export",
      },
      {
        id: "tools-export-personal-data",
        label: "Export Personal Data",
        href: "/wa-admin/tools/export-personal-data",
        capability: "tools:privacy",
      },
      {
        id: "tools-erase-personal-data",
        label: "Erase Personal Data",
        href: "/wa-admin/tools/erase-personal-data",
        capability: "tools:privacy",
      },
      {
        id: "tools-site-health",
        label: "Site Health",
        href: "/wa-admin/tools/site-health",
        capability: "settings:manage",
      },
      {
        id: "tools-scheduled-actions",
        label: "Scheduled Actions",
        href: "/wa-admin/tools/scheduled-actions",
        capability: "settings:manage",
      },
      {
        id: "tools-seo",
        label: "SEO",
        href: "/wa-admin/tools/seo",
        capability: "settings:manage",
      },
      {
        id: "tools-redirects",
        label: "Redirections",
        href: "/wa-admin/tools/redirects",
        capability: "settings:manage",
      },
      {
        id: "tools-seo-bulk",
        label: "SEO Bulk Editor",
        href: "/wa-admin/tools/seo-bulk",
        capability: "settings:manage",
      },
    ],
  },
  {
    id: "settings",
    label: "Settings",
    href: "/wa-admin/settings/general",
    icon: "Settings",
    capability: "settings:manage",
    children: [
      "General",
      "Writing",
      "Reading",
      "Discussion",
      "Media",
      "Permalinks",
      "Privacy",
      "Security",
      "SEO",
      "Inbox",
      "Providers",
      "Site",
    ].map((label) => ({
      id: `settings-${label.toLowerCase()}`,
      label,
      href: `/wa-admin/settings/${label.toLowerCase()}`,
      capability: "settings:manage",
    })),
  },
]

const ICONS: Record<string, string> = { posts: "Pin", pages: "FileText" }

/** Drops items the caller cannot use; a parent without its own capability needs a visible child. */
function filterMenu(defs: MenuDef[], allowed: (capability: string) => boolean): MenuItem[] {
  const out: MenuItem[] = []
  for (const { capability, children, ...item } of defs) {
    if (capability && !allowed(capability)) continue
    const visible = children ? filterMenu(children, allowed) : undefined
    if (children && !capability && visible?.length === 0) continue
    out.push(visible ? { ...item, children: visible } : item)
  }
  return out
}

/** The admin shell manifest (docs/06 §0): menu, "+ New" items, caller and site name. */
export async function getManifest(ctx: ServiceContext, user: ManifestUser): Promise<AdminManifest> {
  if (!ctx.user) throw new ServiceError(401, "UNAUTHENTICATED", msg("Sign in required"))
  const subject = ctx.user
  const allowed = (capability: string) => can(subject, capability)
  const db = ctx.platform.db.client
  const rows = await db
    .select()
    .from(collections)
    .where(eq(collections.active, true))
    .orderBy(asc(collections.sortOrder), asc(collections.slug))
  const listed = rows.filter((row) => !row.hidden).sort((a, b) => rank(a.slug) - rank(b.slug))
  const shown = (await db.select().from(taxonomies).orderBy(asc(taxonomies.name))).filter(
    (row) => row.active && row.showUi && row.showInMenu,
  )
  // A taxonomy shared by several collections is listed under the first one only.
  const placed = new Set<string>()
  const content = listed.map((row) => {
    const attached = shown.filter(
      (taxonomy) => taxonomy.collections.includes(row.slug) && !placed.has(taxonomy.name),
    )
    for (const taxonomy of attached) placed.add(taxonomy.name)
    return contentMenu(
      row.slug,
      row.label,
      row.labelSingular,
      ICONS[row.slug] ?? "FileText",
      attached,
    )
  })
  const dashboard: MenuDef = {
    id: "dashboard",
    label: "Dashboard",
    href: "/wa-admin",
    icon: "LayoutDashboard",
  }
  const menu = filterMenu([dashboard, ...content, ...coreTail], allowed)
  // Without the Users menu, Profile is a top-level item (any signed-in role edits their own).
  if (!allowed("users:list")) {
    const at = menu.findIndex((item) => item.id === "tools")
    const profile = { id: "profile", label: "Profile", href: "/wa-admin/profile", icon: "Users" }
    menu.splice(at < 0 ? menu.length : at, 0, profile)
  }
  const commentsItem = menu.find((item) => item.id === "comments")
  if (commentsItem) {
    const pending = await pendingCommentCount(ctx)
    if (pending > 0) commentsItem.badge = pending
  }
  const newItems = allowed("content:create")
    ? listed.map((row) => ({
        id: `new-${row.slug}`,
        label: row.labelSingular,
        href: `${contentMenu(row.slug, row.label, row.labelSingular, "").href}/new`,
      }))
    : []
  const [site] = await db.select().from(options).where(eq(options.key, "site:blogname"))
  const siteName =
    typeof site?.value === "string" && site.value.trim() ? site.value : DEFAULT_SITE_NAME
  return { siteName, user, menu, newItems }
}

/** Posts first, then Pages, then the other collections in their stored order. */
function rank(slug: string): number {
  if (slug === "posts") return 0
  if (slug === "pages") return 1
  return 2
}
