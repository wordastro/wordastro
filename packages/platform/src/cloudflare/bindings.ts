import type { AiRunner } from "../types/ai.ts"

/** `wrangler.jsonc` binding names; resolved from env keys. */
export interface CloudflareBindings {
  DB?: D1Database
  MEDIA?: R2Bucket
  CACHE?: KVNamespace
  JOBS?: Queue
  EMAIL?: SendEmail
  IMAGES?: ImagesBinding
  AI?: AiRunner
  RATE_LIMIT?: RateLimit
  LOADER?: Fetcher
  [name: string]: unknown
}

export interface ScheduledEventLike {
  cron: string
  scheduledTime: number
}
