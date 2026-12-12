import type { RateLimiter, RateLimitOptions, RateLimitResult } from "../types/rate-limiter.ts"
import type { SqlExecutor } from "./sql.ts"

interface LimitRow {
  count: number
  window_start: number
}

/** Sabit pencere; tek atomik `INSERT … ON CONFLICT … RETURNING` ile sayar. */
export function createSqliteRateLimiter(executor: SqlExecutor): RateLimiter {
  let ready: Promise<void> | null = null

  const init = async (): Promise<void> => {
    if (!ready) {
      ready = executor
        .run(
          "CREATE TABLE IF NOT EXISTS wa_rate_limits (key TEXT PRIMARY KEY, window_start INTEGER NOT NULL, count INTEGER NOT NULL)",
        )
        .then(() => undefined)
    }
    await ready
  }

  return {
    async limit(key: string, options: RateLimitOptions): Promise<RateLimitResult> {
      await init()
      const now = Date.now()
      const windowStart = Math.floor(now / options.windowMs) * options.windowMs
      const rows = await executor.all<LimitRow>(
        `INSERT INTO wa_rate_limits (key, window_start, count) VALUES (?, ?, 1)
         ON CONFLICT(key) DO UPDATE SET
           count = CASE WHEN wa_rate_limits.window_start = excluded.window_start
                        THEN wa_rate_limits.count + 1 ELSE 1 END,
           window_start = excluded.window_start
         RETURNING count, window_start`,
        [key, windowStart],
      )
      const row = rows[0] ?? { count: 1, window_start: windowStart }
      return {
        success: row.count <= options.limit,
        remaining: Math.max(0, options.limit - row.count),
        resetAt: new Date(row.window_start + options.windowMs),
      }
    },
  }
}
