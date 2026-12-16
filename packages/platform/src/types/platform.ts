import type { AiRunner } from "./ai.ts"
import type { Cache } from "./cache.ts"
import type { ClientIp } from "./client-ip.ts"
import type { Database } from "./database.ts"
import type { ImageTransformer } from "./image-transformer.ts"
import type { Mailer } from "./mailer.ts"
import type { ObjectStorage } from "./object-storage.ts"
import type { Queue } from "./queue.ts"
import type { RateLimiter } from "./rate-limiter.ts"
import type { Realtime } from "./realtime.ts"
import type { Scheduler } from "./scheduler.ts"
import type { Secrets } from "./secrets.ts"

export interface PlatformFeatures {
  storage: boolean
  cache: boolean
  queue: boolean
  scheduler: boolean
  mail: boolean
  images: boolean
  realtime: boolean
  sandbox: boolean
}

export interface Platform {
  db: Database
  storage: ObjectStorage
  cache: Cache
  queue: Queue
  scheduler: Scheduler
  mailer: Mailer
  images: ImageTransformer
  realtime: Realtime
  secrets: Secrets
  clientIp: ClientIp
  rateLimiter: RateLimiter
  features: PlatformFeatures
  /** Workers AI binding when the platform provides one. */
  ai?: AiRunner
  /** Releases open resources (test and shutdown path). */
  dispose?(): Promise<void>
}
