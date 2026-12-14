// Tools > Export / Erase Personal Data list (docs/06 §10.7): one kind, status tabs, email search.
import { privacyRequests } from "@wa/db"
import { and, count, desc, eq, sql } from "drizzle-orm"
import { z } from "zod"
import { parseInput, requireCan, type ServiceContext } from "./context.ts"
import {
  PRIVACY_CAPABILITY,
  PRIVACY_KINDS,
  PRIVACY_STATUSES,
  type PrivacyRequestView,
  type PrivacyStatus,
  privacyView,
} from "./privacy.ts"

export const privacyListSchema = z.object({
  kind: z.enum(PRIVACY_KINDS),
  status: z.enum(PRIVACY_STATUSES).optional(),
  /** Email contains this text. */
  s: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(100).default(20),
})
export type PrivacyListQuery = z.input<typeof privacyListSchema>

export interface PrivacyPage {
  items: PrivacyRequestView[]
  total: number
  page: number
  pages: number
  counts: Record<"all" | PrivacyStatus, number>
}

export async function listPrivacyRequests(
  ctx: ServiceContext,
  query: PrivacyListQuery,
): Promise<PrivacyPage> {
  requireCan(ctx, PRIVACY_CAPABILITY)
  const { kind, status, s, page, perPage } = parseInput(privacyListSchema, query)
  const db = ctx.platform.db.client
  const ofKind = eq(privacyRequests.kind, kind)
  const grouped = await db
    .select({ status: privacyRequests.status, n: count() })
    .from(privacyRequests)
    .where(ofKind)
    .groupBy(privacyRequests.status)
  const counts = { all: 0, pending: 0, confirmed: 0, completed: 0, failed: 0 }
  for (const row of grouped) {
    counts.all += row.n
    if (row.status in counts) counts[row.status as PrivacyStatus] += row.n
  }
  const where = and(
    ofKind,
    status ? eq(privacyRequests.status, status) : undefined,
    s ? sql`instr(${privacyRequests.email}, ${s.toLowerCase()}) > 0` : undefined,
  )
  const [filtered] = s ? await db.select({ n: count() }).from(privacyRequests).where(where) : []
  const total = filtered?.n ?? (status ? counts[status] : counts.all)
  const rows = await db
    .select()
    .from(privacyRequests)
    .where(where)
    .orderBy(desc(privacyRequests.createdAt), desc(privacyRequests.id))
    .limit(perPage)
    .offset((page - 1) * perPage)
  return {
    items: rows.map(privacyView),
    total,
    page,
    pages: Math.max(1, Math.ceil(total / perPage)),
    counts,
  }
}
