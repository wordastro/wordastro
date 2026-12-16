// Provider outbox admin list (docs/10 provider.md §7, §16): read-only paged view over
// `provider:%` jobs, admin-only, with `needsAttention` derived from `args`.
import { jobs } from "@wa/db"
import { and, count, desc, eq, like } from "drizzle-orm"
import { z } from "zod"
import { parseInput, requireCan, type ServiceContext } from "../services/context.ts"

export const providerOutboxListSchema = z.object({
  status: z.enum(["queued", "failed", "done"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(100).default(20),
})
export type ProviderOutboxListQuery = z.input<typeof providerOutboxListSchema>

export interface ProviderOutboxJobView {
  id: string
  hook: string
  status: string
  scheduledAt: string
  updatedAt: string
  recurrence: string | null
  attempts: number
  lastError: string | null
  idempotencyKey: string | null
  flowId: string | null
  needsAttention: boolean
}

export interface ProviderOutboxPage {
  items: ProviderOutboxJobView[]
  total: number
  page: number
  pages: number
}

function argsRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {}
}

function outboxView(row: typeof jobs.$inferSelect): ProviderOutboxJobView {
  const { id, hook, status, scheduledAt, updatedAt, recurrence, attempts, lastError } = row
  return {
    id,
    hook,
    status,
    scheduledAt,
    updatedAt,
    recurrence,
    attempts,
    lastError,
    idempotencyKey: row.idempotencyKey,
    flowId: row.flowId,
    needsAttention: argsRecord(row.args).needsAttention === true,
  }
}

/** Admin outbox list: provider hooks only, paged like `listJobs`, with `needsAttention`. */
export async function listProviderOutbox(
  ctx: ServiceContext,
  query: ProviderOutboxListQuery = {},
): Promise<ProviderOutboxPage> {
  requireCan(ctx, "settings:manage")
  const { status, page, perPage } = parseInput(providerOutboxListSchema, query)
  const db = ctx.platform.db.client
  const where = and(like(jobs.hook, "provider:%"), status ? eq(jobs.status, status) : undefined)
  const [totalRow] = await db.select({ n: count() }).from(jobs).where(where)
  const total = totalRow?.n ?? 0
  const rows = await db
    .select()
    .from(jobs)
    .where(where)
    .orderBy(desc(jobs.scheduledAt), desc(jobs.id))
    .limit(perPage)
    .offset((page - 1) * perPage)
  return {
    items: rows.map(outboxView),
    total,
    page,
    pages: Math.max(1, Math.ceil(total / perPage)),
  }
}
