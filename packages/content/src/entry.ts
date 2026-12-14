// Entry rows to the Astro live entry shape (docs/05 §2).
import { verifyPreviewToken } from "@wa/core"
import { type Entry, revisions } from "@wa/db"
import type { Platform } from "@wa/platform"
import { eq } from "drizzle-orm"

export interface CacheHint {
  tags: string[]
  lastModified?: Date
}

export interface WaHeading {
  depth: number
  slug: string
  text: string
}

/** Astro's `rendered` shape (docs/05 §2); block entries render through `Blocks.astro` instead. */
export interface WaRendered {
  html: string
  metadata?: { headings?: WaHeading[]; [key: string]: unknown }
}

/** System fields (camelCase, `Date` objects) plus the entry's custom fields. */
export interface WaEntryData extends Record<string, unknown> {
  id: string
  collection: string
  slug: string
  status: string
  title: string | null
  excerpt: string | null
  content: unknown
  contentFormat: string
  locale: string
  authorId: string | null
  template: string | null
  sticky: boolean
  menuOrder: number
  publishedAt: Date | null
  createdAt: Date
  updatedAt: Date
  /** Public path from the permalink settings. */
  url: string
}

export interface WaEntry {
  /** URL slug; the DB id is `data.id` (G03). */
  id: string
  data: WaEntryData
  cacheHint: CacheHint
  /** Markdown body output; `render(entry)` returns `<Content />` from it. */
  rendered?: WaRendered
}

export const entryTags = (row: Pick<Entry, "id" | "collection">) => [
  `wa:entry:${row.id}`,
  `wa:collection:${row.collection}`,
]

export function toLiveEntry(row: Entry, url: string): WaEntry {
  const custom = row.data ?? {}
  const data: WaEntryData = {
    ...custom,
    id: row.id,
    collection: row.collection,
    slug: row.slug,
    status: row.status,
    title: row.title,
    excerpt: row.excerpt,
    content: row.content,
    contentFormat: row.contentFormat,
    locale: row.locale,
    authorId: row.authorId,
    template: row.template,
    sticky: row.sticky,
    menuOrder: row.menuOrder,
    publishedAt: row.publishedAt ? new Date(row.publishedAt) : null,
    createdAt: new Date(row.createdAt),
    updatedAt: new Date(row.updatedAt),
    url,
  }
  return {
    id: row.slug,
    data,
    cacheHint: { tags: entryTags(row), lastModified: data.updatedAt },
  }
}

/** True only for a valid token issued for exactly this entry (docs/05 §10). */
export async function previewUnlocks(
  platform: Platform,
  token: string | null | undefined,
  row: Pick<Entry, "id" | "collection">,
): Promise<boolean> {
  if (!token) return false
  const payload = await verifyPreviewToken(platform, token)
  return payload?.cid === `${row.collection}:${row.id}`
}

/** Preview shows the pending draft revision when there is one. */
export async function withDraft(platform: Platform, row: Entry): Promise<Entry> {
  if (!row.draftRevisionId) return row
  const [draft] = await platform.db.client
    .select()
    .from(revisions)
    .where(eq(revisions.id, row.draftRevisionId))
  if (!draft) return row
  const { title, excerpt, content, data } = draft
  return { ...row, title, excerpt, content, data }
}
