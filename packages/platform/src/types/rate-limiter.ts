export interface RateLimitOptions {
  limit: number
  windowMs: number
}

export interface RateLimitResult {
  success: boolean
  remaining: number
  resetAt: Date
}

export interface RateLimiter {
  limit(key: string, options: RateLimitOptions): Promise<RateLimitResult>
}
