// Provider outbox over the existing `jobs` table (docs/10 provider.md §7, §10, §15):
// enqueue rows beside a state change, drain them with a short lock, retry with backoff and
// flag jobs for attention after five failed attempts.
import { jobs, type NewJob, nowIso, ulid } from "@wa/db"
import type { Platform, WaDatabaseClient } from "@wa/platform"
import { and, asc, eq, isNull, like, lt, lte, or } from "drizzle-orm"
import { onFlowJobDone, onFlowJobFailed } from "./flows.ts"
import { purgeExpiredHolds } from "./holds.ts"
import { type ProviderRegistry, providerRegistryFor } from "./registry.ts"
import type { RemoteCallOptions } from "./remote.ts"

export const PROVIDER_BACKOFF_MINUTES = [1, 5, 15, 60, 240] as const
export const PROVIDER_MAX_ATTEMPTS = 5
export const PROVIDER_LOCK_MS = 2 * 60 * 1000
const PROVIDER_HOOK_PREFIX = "provider:"
const PROVIDER_HOOK_PATTERN = /^provider:([a-z0-9_-]+)@(\d+)\.(.+)$/

export function providerHook(ref: string, op: string): string {
  return `${PROVIDER_HOOK_PREFIX}${ref}.${op}`
}

/** Attempt 1 waits 1 minute, then 5, 15, 60 and 240; later attempts stay at 240. */
export function backoffMinutes(attempt: number): number {
  const index = Math.min(Math.max(attempt, 1), PROVIDER_BACKOFF_MINUTES.length) - 1
  return PROVIDER_BACKOFF_MINUTES[index] ?? PROVIDER_BACKOFF_MINUTES[0]
}

export interface ProviderCallInput {
  /** Contract reference, such as `email@1`. */
  ref: string
  op: string
  input: unknown
  idempotencyKey: string
  flowId?: string
}

export type ProviderJobRow = NewJob & { id: string }

/** Builds the `jobs` insert row; put it in the same batch/transaction as the caller's change. */
export function providerJobRow(call: ProviderCallInput): ProviderJobRow {
  const now = nowIso()
  return {
    id: ulid(),
    hook: providerHook(call.ref, call.op),
    args: { input: call.input },
    status: "queued",
    scheduledAt: now,
    attempts: 0,
    idempotencyKey: call.idempotencyKey,
    flowId: call.flowId ?? null,
    claimedBy: null,
    claimedAt: null,
    lastError: null,
    createdAt: now,
    updatedAt: now,
  }
}

/** Inserts the call idempotently; a duplicate key returns the existing job id. */
export async function enqueueProviderCall(
  db: WaDatabaseClient,
  call: ProviderCallInput,
): Promise<string> {
  const row = providerJobRow(call)
  const inserted = await db
    .insert(jobs)
    .values(row)
    .onConflictDoNothing()
    .returning({ id: jobs.id })
  if (inserted[0]) return inserted[0].id
  const [existing] = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(eq(jobs.idempotencyKey, call.idempotencyKey))
    .limit(1)
  return existing?.id ?? row.id
}

type CallableProviders = Record<
  string,
  Record<string, (input: unknown, options?: RemoteCallOptions) => Promise<unknown>>
>

function argsRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {}
}

function parseProviderHook(hook: string): { contract: string; op: string } | null {
  const match = PROVIDER_HOOK_PATTERN.exec(hook)
  if (!match) return null
  return { contract: match[1] ?? "", op: match[3] ?? "" }
}

async function callProvider(
  platform: Platform,
  row: typeof jobs.$inferSelect,
  registry?: ProviderRegistry,
): Promise<unknown> {
  const parsed = parseProviderHook(row.hook)
  if (!parsed) throw new Error(`Invalid provider hook: ${row.hook}`)
  const providers = (registry ?? providerRegistryFor(platform)).bind(platform)
    .providers as unknown as CallableProviders
  const operation = providers[parsed.contract]?.[parsed.op]
  if (typeof operation !== "function") {
    throw new Error(`Unknown provider operation: ${row.hook}`)
  }
  const options = row.idempotencyKey ? { idempotencyKey: row.idempotencyKey } : undefined
  return await operation(argsRecord(row.args).input, options)
}

async function claimRow(
  platform: Platform,
  row: typeof jobs.$inferSelect,
  workerId: string,
  nowText: string,
): Promise<boolean> {
  const oldClaim =
    row.claimedAt === null ? isNull(jobs.claimedAt) : eq(jobs.claimedAt, row.claimedAt)
  const updated = await platform.db.client
    .update(jobs)
    .set({ status: "running", claimedBy: workerId, claimedAt: nowText, updatedAt: nowText })
    .where(and(eq(jobs.id, row.id), eq(jobs.status, row.status), oldClaim))
    .returning({ id: jobs.id })
  return updated.length > 0
}

type RunOutcome = "done" | "retried" | "failed"

async function executeRow(
  platform: Platform,
  row: typeof jobs.$inferSelect,
  nowMs: number,
  registry?: ProviderRegistry,
): Promise<RunOutcome> {
  const db = platform.db.client
  const nowText = new Date(nowMs).toISOString()
  const currentArgs = argsRecord(row.args)
  let result: unknown
  try {
    result = await callProvider(platform, row, registry)
  } catch (error) {
    const attempts = row.attempts + 1
    const message = (error instanceof Error ? error.message : String(error)).slice(0, 1000)
    const failed = attempts >= PROVIDER_MAX_ATTEMPTS
    // No `needs_attention` column exists; flag attention in the existing `args` JSON.
    const args = failed ? { ...currentArgs, needsAttention: true } : currentArgs
    const scheduledAt = new Date(nowMs + backoffMinutes(attempts) * 60_000).toISOString()
    await db
      .update(jobs)
      .set({
        status: failed ? "failed" : "queued",
        attempts,
        lastError: message,
        scheduledAt,
        args,
        claimedBy: null,
        claimedAt: null,
        updatedAt: nowText,
      })
      .where(eq(jobs.id, row.id))
    if (failed && row.flowId) await onFlowJobFailed(platform, row, nowText)
    return failed ? "failed" : "retried"
  }
  // `jobs` has no result column; the result rides in the existing `args` JSON (no migration).
  await db
    .update(jobs)
    .set({
      status: "done",
      args: { ...currentArgs, result },
      lastError: null,
      claimedBy: null,
      claimedAt: null,
      updatedAt: nowText,
    })
    .where(eq(jobs.id, row.id))
  if (row.flowId) await onFlowJobDone(platform, row, result, nowText)
  return "done"
}

export interface DrainOutboxOptions {
  now: Date
  limit?: number
  workerId?: string
  /** Overrides the platform registry (tests with custom contracts). */
  registry?: ProviderRegistry
}

export interface DrainOutboxResult {
  done: number
  retried: number
  failed: number
}

/** Runs due provider jobs once; at most `limit` jobs and two writes per job. */
export async function drainOutbox(
  platform: Platform,
  options: DrainOutboxOptions,
): Promise<DrainOutboxResult> {
  const result: DrainOutboxResult = { done: 0, retried: 0, failed: 0 }
  const limit = options.limit ?? 10
  if (limit <= 0) return result
  const workerId = options.workerId ?? "provider-outbox"
  const nowMs = options.now.getTime()
  const nowText = new Date(nowMs).toISOString()
  const lockCutoff = new Date(nowMs - PROVIDER_LOCK_MS).toISOString()
  const rows = await platform.db.client
    .select()
    .from(jobs)
    .where(
      and(
        like(jobs.hook, "provider:%"),
        lte(jobs.scheduledAt, nowText),
        or(
          eq(jobs.status, "queued"),
          and(
            eq(jobs.status, "running"),
            or(isNull(jobs.claimedAt), lt(jobs.claimedAt, lockCutoff)),
          ),
        ),
      ),
    )
    .orderBy(asc(jobs.scheduledAt), asc(jobs.id))
    .limit(limit)
  for (const row of rows) {
    if (!(await claimRow(platform, row, workerId, nowText))) continue
    const outcome = await executeRow(platform, row, nowMs, options.registry)
    result[outcome] += 1
  }
  return result
}

/** Runs one job inside `waitUntil`; without `waitUntil` the cron drain picks it up later. */
export function dispatchSoon(
  platform: Platform,
  jobId: string,
  waitUntil?: (promise: Promise<unknown>) => void,
): void {
  if (!waitUntil) return
  waitUntil(runJobById(platform, jobId))
}

async function runJobById(platform: Platform, jobId: string): Promise<void> {
  const db = platform.db.client
  const [row] = await db.select().from(jobs).where(eq(jobs.id, jobId)).limit(1)
  if (!row) return
  const now = new Date()
  const expired =
    row.status === "running" &&
    (row.claimedAt === null ||
      row.claimedAt < new Date(now.getTime() - PROVIDER_LOCK_MS).toISOString())
  if (row.status !== "queued" && !expired) return
  if (!(await claimRow(platform, row, "waitUntil", now.toISOString()))) return
  await executeRow(platform, row, now.getTime())
}

const outboxScheduled = new WeakSet<object>()

/** Registers the minute cron drain once per platform. */
export function registerProviderOutbox(platform: Platform): void {
  if (outboxScheduled.has(platform)) return
  if (!platform.features?.scheduler) return
  outboxScheduled.add(platform)
  try {
    platform.scheduler.add({
      name: "provider-outbox",
      cron: "* * * * *",
      handler: async () => {
        const now = new Date()
        await drainOutbox(platform, { now, workerId: "cron" })
        await purgeExpiredHolds(platform.db.client, now)
      },
    })
  } catch {
    // Some platform proxies advertise a scheduler they cannot expose (for example the Hono CLI bundle).
  }
}
