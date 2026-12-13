import type { RateLimiter, RateLimitOptions, RateLimitResult } from "../types/rate-limiter.ts"

interface Window {
  start: number
  count: number
}

export interface MemoryRateLimiterOptions {
  now?: () => number
}

/** In-memory fixed window; the counter resets at the window boundary. */
export function createMemoryRateLimiter(options: MemoryRateLimiterOptions = {}): RateLimiter {
  const now = options.now ?? Date.now
  const windows = new Map<string, Window>()

  return {
    async limit(key: string, limitOptions: RateLimitOptions): Promise<RateLimitResult> {
      const current = now()
      const start = Math.floor(current / limitOptions.windowMs) * limitOptions.windowMs
      let window = windows.get(key)
      if (!window || window.start !== start) {
        window = { start, count: 0 }
        windows.set(key, window)
      }
      window.count += 1
      return {
        success: window.count <= limitOptions.limit,
        remaining: Math.max(0, limitOptions.limit - window.count),
        resetAt: new Date(start + limitOptions.windowMs),
      }
    },
  }
}
