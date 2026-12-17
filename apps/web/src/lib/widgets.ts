// Public widget areas for the site (docs/18 §8, docs/12 §4).

import { contentPlatform } from "@wa/content"
import {
  getPublicWidgetArea,
  previewWidgetAreas,
  ServiceError,
  type WidgetAreaView,
  widgetsCacheTag,
} from "@wa/core"
import type { Database, Platform } from "@wa/platform"

export type { WidgetAreaView }

export interface WidgetAreaReadOptions {
  /** `_preview` token of the widgets live preview; invalid tokens fall back to saved state. */
  previewToken?: string | null
  /** Platform for preview token verification; defaults to the shared content platform. */
  platform?: Platform
}

async function withPreview(
  id: string,
  area: WidgetAreaView,
  options: WidgetAreaReadOptions,
): Promise<WidgetAreaView> {
  const token = options.previewToken
  if (!token) return area
  const platform = options.platform ?? (await contentPlatform())
  const areas = await previewWidgetAreas(platform, token)
  const blocks = areas?.[id]
  if (!blocks) return area
  const now = new Date().toISOString()
  return {
    ...area,
    widgets: blocks.map((content, index) => ({
      id: `preview-${index}`,
      area: id,
      sortOrder: index,
      kind: "blocks",
      title: null,
      content,
      menuName: null,
      componentId: null,
      props: null,
      updatedBy: null,
      createdAt: now,
      updatedAt: now,
    })),
  }
}

/** Ordered widgets of a public area; `null` for unknown and `_inactive` areas. */
export async function getWidgetArea(
  id: string,
  db?: Database,
  options: WidgetAreaReadOptions = {},
): Promise<WidgetAreaView | null> {
  const database = db ?? (await contentPlatform()).db
  try {
    return await withPreview(id, await getPublicWidgetArea(database, id), options)
  } catch (error) {
    if (error instanceof ServiceError && error.status === 404) return null
    throw error
  }
}

export async function hasWidgets(
  id: string,
  db?: Database,
  options: WidgetAreaReadOptions = {},
): Promise<boolean> {
  return ((await getWidgetArea(id, db, options))?.widgets.length ?? 0) > 0
}

/** Adds the service's invalidation tag to a page's cache tags. */
export function tagWidgetArea(tags: string[] | undefined, id: string): string[] {
  return [...new Set([...(tags ?? []), widgetsCacheTag(id)])]
}
