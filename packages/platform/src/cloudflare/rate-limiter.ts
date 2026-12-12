import type { SqlExecutor } from "../shared/sql.ts"
import { createSqliteRateLimiter } from "../shared/sqlite-rate-limiter.ts"
import type { RateLimiter, RateLimitOptions, RateLimitResult } from "../types/rate-limiter.ts"

export interface CloudflareRateLimiterOptions {
  binding?: RateLimit
  sql?: SqlExecutor
}

/** Workers Rate Limiting binding varsa o, yoksa D1 sabit pencere. */
export function createCloudflareRateLimiter(options: CloudflareRateLimiterOptions): RateLimiter {
  const d1Limiter = options.sql ? createSqliteRateLimiter(options.sql) : null

  return {
    async limit(key: string, limitOptions: RateLimitOptions): Promise<RateLimitResult> {
      if (options.binding) {
        const outcome = await options.binding.limit({ key })
        return {
          success: outcome.success,
          remaining: outcome.success ? Math.max(0, limitOptions.limit - 1) : 0,
          resetAt: new Date(Date.now() + limitOptions.windowMs),
        }
      }
      if (!d1Limiter) throw new Error("Rate Limiter binding ve D1 yok")
      return d1Limiter.limit(key, limitOptions)
    },
  }
}
