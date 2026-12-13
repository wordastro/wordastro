import { randomUUID } from "node:crypto"
import type { SqlExecutor } from "../shared/sql.ts"
import type {
  Queue,
  QueueHandler,
  QueueJob,
  QueueSendOptions,
  QueueSendResult,
} from "../types/queue.ts"

export interface NodeQueueOptions {
  sql: SqlExecutor
  pollMs?: number
}

interface JobRow {
  id: string
  type: string
  payload: string
  attempts: number
  created_at: number
}

/** `wa_jobs` table plus an in-process worker. The same `idempotencyKey` does not enqueue twice. */
export function createNodeQueue(options: NodeQueueOptions): Queue {
  const { sql } = options
  const pollMs = options.pollMs ?? 500
  const handlers = new Set<QueueHandler>()
  let timer: ReturnType<typeof setInterval> | null = null

  const ensureSchema = async (): Promise<void> => {
    await sql.run(
      `CREATE TABLE IF NOT EXISTS wa_jobs (
         id TEXT PRIMARY KEY,
         type TEXT NOT NULL,
         payload TEXT NOT NULL,
         attempts INTEGER NOT NULL DEFAULT 0,
         run_at INTEGER NOT NULL,
         created_at INTEGER NOT NULL
       )`,
    )
    await sql.run(
      `CREATE TABLE IF NOT EXISTS wa_job_keys (
         idempotency_key TEXT PRIMARY KEY,
         job_id TEXT NOT NULL,
         created_at INTEGER NOT NULL
       )`,
    )
  }

  const runOne = async (row: JobRow): Promise<boolean> => {
    const job: QueueJob = {
      id: row.id,
      type: row.type,
      payload: JSON.parse(row.payload) as unknown,
      attempts: row.attempts,
      createdAt: new Date(row.created_at).toISOString(),
    }
    try {
      for (const handler of handlers) await handler(job)
      await sql.run("DELETE FROM wa_jobs WHERE id = ?", [row.id])
      return true
    } catch {
      const attempts = row.attempts + 1
      const delay = Math.min(attempts, 5) * 30_000
      await sql.run("UPDATE wa_jobs SET attempts = ?, run_at = ? WHERE id = ?", [
        attempts,
        Date.now() + delay,
        row.id,
      ])
      return false
    }
  }

  const drain = async (): Promise<void> => {
    if (handlers.size === 0) return
    const rows = await sql.all<JobRow>(
      "SELECT id, type, payload, attempts, created_at FROM wa_jobs WHERE run_at <= ? ORDER BY created_at LIMIT 25",
      [Date.now()],
    )
    for (const row of rows) await runOne(row)
  }

  const stopTimer = (): void => {
    if (timer) clearInterval(timer)
    timer = null
  }

  return {
    async send<T>(send: QueueSendOptions<T>): Promise<QueueSendResult> {
      await ensureSchema()
      const id = randomUUID()
      const createdAt = Date.now()
      if (send.idempotencyKey) {
        const claim = await sql.run(
          "INSERT OR IGNORE INTO wa_job_keys (idempotency_key, job_id, created_at) VALUES (?, ?, ?)",
          [send.idempotencyKey, id, createdAt],
        )
        if (claim.changes === 0) {
          const rows = await sql.all<{ job_id: string }>(
            "SELECT job_id FROM wa_job_keys WHERE idempotency_key = ?",
            [send.idempotencyKey],
          )
          return { id: rows[0]?.job_id ?? id, duplicate: true }
        }
      }
      await sql.run(
        "INSERT INTO wa_jobs (id, type, payload, attempts, run_at, created_at) VALUES (?, ?, ?, 0, ?, ?)",
        [
          id,
          send.type,
          JSON.stringify(send.payload ?? null),
          (send.runAt ?? new Date()).getTime(),
          createdAt,
        ],
      )
      await drain()
      return { id, duplicate: false }
    },

    consume(handler: QueueHandler): () => void {
      handlers.add(handler)
      void ensureSchema()
      if (!timer) {
        timer = setInterval(() => void drain(), pollMs)
        timer.unref?.()
      }
      return () => {
        handlers.delete(handler)
        if (handlers.size === 0) stopTimer()
      }
    },
  }
}
