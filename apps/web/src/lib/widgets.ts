// Public widget areas for the site (docs/18 §8, docs/12 §4).

import { contentPlatform } from "@wa/content"
import { getPublicWidgetArea, ServiceError, type WidgetAreaView, widgetsCacheTag } from "@wa/core"
import type { Database } from "@wa/platform"

export type { WidgetAreaView }

/** Ordered widgets of a public area; `null` for unknown and `_inactive` areas. */
export async function getWidgetArea(id: string, db?: Database): Promise<WidgetAreaView | null> {
  const database = db ?? (await contentPlatform()).db
  try {
    return await getPublicWidgetArea(database, id)
  } catch (error) {
    if (error instanceof ServiceError && error.status === 404) return null
    throw error
  }
}

export async function hasWidgets(id: string, db?: Database): Promise<boolean> {
  return ((await getWidgetArea(id, db))?.widgets.length ?? 0) > 0
}

/** Adds the service's invalidation tag to a page's cache tags. */
export function tagWidgetArea(tags: string[] | undefined, id: string): string[] {
  return [...new Set([...(tags ?? []), widgetsCacheTag(id)])]
}
