import { jobs, nowIso, ulid } from "@wa/db"
import { and, count, desc, eq, sql } from "drizzle-orm"
import { z } from "zod"
import { msg } from "../msg.ts"
import { notFound, parseInput, requireCan, type ServiceContext, ServiceError } from "./context.ts"
import { cleanupRevisions } from "./revisions-cleanup.ts"

/** Scheduled Actions (docs/06 §10.5) read and change the `jobs` table; site admins only. */
const JOBS_CAPABILITY = "settings:manage"

export const JOB_STATUSES = ["queued", "running", "done", "failed"] as const
export type JobStatus = (typeof JOB_STATUSES)[number]

export type JobHandler = (ctx: ServiceContext, args: unknown) => Promise<unknown>

/** Core job handlers by hook name; `runJob` is the only caller. */
const HANDLERS: Record<string, JobHandler> = {
  revisions_cleanup: (ctx) => cleanupRevisions(ctx),
}

export const jobListSchema = z.object({
  status: z.enum(JOB_STATUSES).optional(),
  /** Hook name contains this text. */
  s: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(100).default(20),
})
export type JobListQuery = z.input<typeof jobListSchema>

export interface JobView {
  id: string
  hook: string
  status: string
  scheduledAt: string
  updatedAt: string
  recurrence: string | null
  attempts: number
  lastError: string | null
}

export interface JobPage {
  items: JobView[]
  total: number
  page: number
  pages: number
  counts: Record<"all" | JobStatus, number>
}

function view(row: typeof jobs.$inferSelect): JobView {
  const { id, hook, status, scheduledAt, updatedAt, recurrence, attempts, lastError } = row
  return { id, hook, status, scheduledAt, updatedAt, recurrence, attempts, lastError }
}

export async function listJobs(ctx: ServiceContext, query: JobListQuery = {}): Promise<JobPage> {
  requireCan(ctx, JOBS_CAPABILITY)
  const { status, s, page, perPage } = parseInput(jobListSchema, query)
  const db = ctx.platform.db.client
  const grouped = await db
    .select({ status: jobs.status, n: count() })
    .from(jobs)
    .groupBy(jobs.status)
  const counts = { all: 0, queued: 0, running: 0, done: 0, failed: 0 }
  for (const row of grouped) {
    counts.all += row.n
    if (row.status in counts) counts[row.status as JobStatus] += row.n
  }
  const where = and(
    status ? eq(jobs.status, status) : undefined,
    s ? sql`instr(${jobs.hook}, ${s}) > 0` : undefined,
  )
  const [filtered] = s ? await db.select({ n: count() }).from(jobs).where(where) : []
  const total = filtered?.n ?? (status ? counts[status] : counts.all)
  const rows = await db
    .select()
    .from(jobs)
    .where(where)
    .orderBy(desc(jobs.scheduledAt), desc(jobs.id))
    .limit(perPage)
    .offset((page - 1) * perPage)
  return {
    items: rows.map(view),
    total,
    page,
    pages: Math.max(1, Math.ceil(total / perPage)),
    counts,
  }
}

/** Adds a queued job row; `runJob` executes it. */
export async function enqueueJob(
  ctx: ServiceContext,
  hook: string,
  args: unknown = null,
): Promise<JobView> {
  requireCan(ctx, JOBS_CAPABILITY)
  const now = nowIso()
  const row = { id: ulid(), hook, args, status: "queued", scheduledAt: now }
  await ctx.platform.db.client
    .insert(jobs)
    .values({ ...row, attempts: 0, createdAt: now, updatedAt: now })
  return loadJob(ctx, row.id)
}

async function loadJob(ctx: ServiceContext, id: string): Promise<JobView> {
  const [row] = await ctx.platform.db.client.select().from(jobs).where(eq(jobs.id, id))
  if (!row) throw notFound("Job")
  return view(row)
}

/** The job runner: claims the row, calls the hook handler and records done or failed. */
export async function runJob(ctx: ServiceContext, id: string): Promise<JobView> {
  requireCan(ctx, JOBS_CAPABILITY)
  const db = ctx.platform.db.client
  const [row] = await db.select().from(jobs).where(eq(jobs.id, id))
  if (!row) throw notFound("Job")
  if (row.status === "running") throw new ServiceError(409, "CONFLICT", msg("The job is running"))
  const claimedAt = nowIso()
  await db
    .update(jobs)
    .set({
      status: "running",
      attempts: row.attempts + 1,
      claimedBy: ctx.user?.id ?? null,
      claimedAt,
      updatedAt: claimedAt,
    })
    .where(eq(jobs.id, id))
  const handler = HANDLERS[row.hook]
  let lastError: string | null = null
  try {
    if (!handler) throw new Error(`No handler for hook: ${row.hook}`)
    await handler(ctx, row.args)
  } catch (error) {
    lastError = (error instanceof Error ? error.message : String(error)).slice(0, 1000)
  }
  await db
    .update(jobs)
    .set({ status: lastError ? "failed" : "done", lastError, updatedAt: nowIso() })
    .where(eq(jobs.id, id))
  return loadJob(ctx, id)
}

/** Failed → queued, so the runner picks it up again. */
export async function retryJob(ctx: ServiceContext, id: string): Promise<JobView> {
  requireCan(ctx, JOBS_CAPABILITY)
  const job = await loadJob(ctx, id)
  if (job.status !== "failed") {
    throw new ServiceError(409, "CONFLICT", msg("Only failed jobs can be retried"))
  }
  await ctx.platform.db.client
    .update(jobs)
    .set({ status: "queued", lastError: null, scheduledAt: nowIso(), updatedAt: nowIso() })
    .where(eq(jobs.id, id))
  return loadJob(ctx, id)
}

export async function deleteJob(ctx: ServiceContext, id: string): Promise<{ id: string }> {
  requireCan(ctx, JOBS_CAPABILITY)
  await loadJob(ctx, id)
  await ctx.platform.db.client.delete(jobs).where(eq(jobs.id, id))
  return { id }
}
