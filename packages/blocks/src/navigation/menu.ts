// The navigation block stays independent of @wa/content and the database: the app injects the
// menu resolver once at startup, like `configureContent` for Markdown rendering.
export interface NavigationMenuItem {
  id: string
  label: string
  href: string
  target?: string | null
  titleAttr?: string | null
  rel?: string | null
  cssClasses?: string | null
  description?: string | null
  children?: NavigationMenuItem[]
}

export interface NavigationMenu {
  name: string
  label: string
  items: NavigationMenuItem[]
}

export type NavigationResolver = (ref: string) => Promise<NavigationMenu | null>

let resolver: NavigationResolver | null = null

export function configureNavigation(next: NavigationResolver | null): void {
  resolver = next
}

/** The menu for a block's `menuRef`; a missing resolver or failure renders an empty menu. */
export async function navigationMenu(ref: string): Promise<NavigationMenu | null> {
  if (!resolver) return null
  try {
    return await resolver(ref)
  } catch (error) {
    console.error(`Navigation menu "${ref}" failed to resolve`, error)
    return null
  }
}
