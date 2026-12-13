// Admin list screens (docs/06 §1): one page of entries plus per-status counts.
import { entries } from "@wa/db"
import { and, asc, count, desc, eq, isNotNull, isNull, or, type SQL, sql } from "drizzle-orm"
import { z } from "zod"
import { can } from "../auth/capabilities.ts"
import { parseInput, requireCan, type ServiceContext, type ServiceUser } from "./context.ts"
import { type EntryView, toView } from "./entry-access.ts"
import { ftsEntryFilter } from "./search.ts"

export const entryTableSchema = z.object({
  collection: z.string().min(1).max(64),
  /** A stored status, or `trash` for soft-deleted entries; empty means every live entry. */
  status: z.string().max(20).optional(),
  s: z.string().max(200).optional(),
  orderby: z.enum(["date", "title"]).default("date"),
  order: z.enum(["asc", "desc"]).default("desc"),
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(100).default(20),
})

export type EntryTableInput = z.input<typeof entryTableSchema>

export interface EntryTablePage {
  items: EntryView[]
  /** Rows matching the current tab and search. */
  total: number
  page: number
  pages: number
  /** `all` (live entries), every stored status, and `trash`. */
  counts: Record<string, number>
}

/** Same visibility as `listEntries`: drafts need `read_drafts`, others' drafts `edit_others`. */
function visibility(user: ServiceUser): SQL | undefined {
  if (!can(user, "content:read_drafts")) return eq(entries.status, "published")
  if (!can(user, "content:edit_others")) {
    return or(eq(entries.status, "published"), eq(entries.authorId, user.id))
  }
  return undefined
}

/** Tab counts from one grouped query; trashed rows count under `trash`, not their status. */
async function statusCounts(ctx: ServiceContext, base: SQL | undefined) {
  const bucket = sql<string>`case when ${entries.deletedAt} is null then ${entries.status} else 'trash' end`
  const rows = await ctx.platform.db.client
    .select({ bucket, total: count() })
    .from(entries)
    .where(base)
    .groupBy(bucket)
  const counts: Record<string, number> = { all: 0, trash: 0 }
  for (const row of rows) {
    counts[row.bucket] = row.total
    if (row.bucket !== "trash") counts.all = (counts.all ?? 0) + row.total
  }
  return counts
}

/**
 * One page of a collection for the admin list table.
 * shortcut: page/offset pagination; switch to cursor pagination (docs/06 §1) for large tables.
 */
export async function listEntryTable(
  ctx: ServiceContext,
  input: EntryTableInput,
): Promise<EntryTablePage> {
  const user = requireCan(ctx, "content:read")
  const query = parseInput(entryTableSchema, input)
  const base = and(eq(entries.collection, query.collection), visibility(user))
  const counts = await statusCounts(ctx, base)

  const filters: (SQL | undefined)[] = [base]
  if (query.status === "trash") filters.push(isNotNull(entries.deletedAt))
  else {
    filters.push(isNull(entries.deletedAt))
    if (query.status) filters.push(eq(entries.status, query.status))
  }
  const search = query.s ? ftsEntryFilter(query.s) : null
  if (query.s && !search) {
    return { items: [], total: 0, page: 1, pages: 1, counts }
  }
  if (search) filters.push(search)
  const where = and(...filters)

  const db = ctx.platform.db.client
  const [totalRow] = await db.select({ total: count() }).from(entries).where(where)
  const total = totalRow?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / query.perPage))
  const page = Math.min(query.page, pages)
  const column =
    query.orderby === "title"
      ? sql`lower(coalesce(${entries.title}, ''))`
      : sql`coalesce(${entries.publishedAt}, ${entries.createdAt})`
  const direction = query.order === "asc" ? asc : desc
  const rows = await db
    .select()
    .from(entries)
    .where(where)
    .orderBy(direction(column), direction(entries.id))
    .limit(query.perPage)
    .offset((page - 1) * query.perPage)
  return { items: rows.map(toView), total, page, pages, counts }
}

/** Published entries per collection for the dashboard "At a Glance" card. */
export async function countPublishedByCollection(
  ctx: ServiceContext,
): Promise<Record<string, number>> {
  requireCan(ctx, "content:read")
  const rows = await ctx.platform.db.client
    .select({ collection: entries.collection, total: count() })
    .from(entries)
    .where(and(eq(entries.status, "published"), isNull(entries.deletedAt)))
    .groupBy(entries.collection)
  return Object.fromEntries(rows.map((row) => [row.collection, row.total]))
}
