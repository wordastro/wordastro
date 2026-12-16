// Changeset Inbox read side: row → view mapping and the list/query helpers.
import { changesets } from "@wa/db"
import { count, desc, eq } from "drizzle-orm"
import { z } from "zod"
import { parseInput, requireCan, type ServiceContext } from "../services/context.ts"

const STATUSES = ["pending", "merged", "rejected", "reverted"] as const
const PAGE_SIZE = 20

export const changesetListSchema = z.object({
  status: z.enum(STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
})

export interface ChangesetView {
  id: string
  kind: string
  target: string
  diff: Record<string, unknown> | null
  capabilities: string[] | null
  allowedHosts: string[] | null
  status: string
  source: string
  authorId: string | null
  decidedBy: string | null
  decidedAt: string | null
  createdAt: string
}

export interface ChangesetPage {
  items: ChangesetView[]
  total: number
  page: number
  pages: number
}

export type ChangesetRow = typeof changesets.$inferSelect

export function view(row: ChangesetRow): ChangesetView {
  return {
    id: row.id,
    kind: row.kind,
    target: row.target,
    diff: row.diff ?? null,
    capabilities: row.capabilities ?? null,
    allowedHosts: row.allowedHosts ?? null,
    status: row.status,
    source: row.source,
    authorId: row.authorId,
    decidedBy: row.decidedBy,
    decidedAt: row.decidedAt,
    createdAt: row.createdAt,
  }
}

export function textField(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null
}

/** Inbox list; newest first, optional status filter and page. */
export async function listChangesets(
  ctx: ServiceContext,
  query: { status?: string; page?: number } = {},
): Promise<ChangesetPage> {
  requireCan(ctx, "settings:manage")
  const parsed = parseInput(changesetListSchema, query)
  const db = ctx.platform.db.client
  const where = parsed.status ? eq(changesets.status, parsed.status) : undefined
  const rows = await db
    .select()
    .from(changesets)
    .where(where)
    .orderBy(desc(changesets.createdAt), desc(changesets.id))
    .limit(PAGE_SIZE)
    .offset((parsed.page - 1) * PAGE_SIZE)
  const [totalRow] = await db.select({ total: count() }).from(changesets).where(where)
  const total = totalRow?.total ?? 0
  return {
    items: rows.map(view),
    total,
    page: parsed.page,
    pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
  }
}
