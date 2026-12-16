import type { AiRunner } from "../types/ai.ts"
import type { Platform, PlatformFeatures } from "../types/platform.ts"
import type { CloudflareBindings } from "./bindings.ts"
import { createCloudflareCache } from "./cache.ts"
import { createCloudflareClientIp } from "./client-ip.ts"
import { openCloudflareDatabase } from "./database.ts"
import { createCloudflareImages } from "./images.ts"
import { createCloudflareMailer } from "./mailer.ts"
import { createCloudflareQueue } from "./queue.ts"
import { createCloudflareRateLimiter } from "./rate-limiter.ts"
import { createCloudflareRealtime } from "./realtime.ts"
import { createCloudflareScheduler } from "./scheduler.ts"
import { createCloudflareSecrets } from "./secrets.ts"
import { createCloudflareStorage } from "./storage.ts"

export interface CloudflareConfig {
  /** `wrangler.jsonc` binding names. */
  db?: string
  storage?: string
  cache?: string
  queue?: string
  loader?: string
  /** `false` disables the mail feature. */
  email?: string | false
  images?: boolean
  /** Workers AI binding name (default `AI`); `false` disables it. */
  ai?: string | false
  rateLimit?: string
  baseUrl?: string
  uploadSecret?: string
}

export interface CloudflarePlatformFactory {
  readonly kind: "cloudflare"
  create(env: CloudflareBindings): Promise<Platform>
}

/** Cloudflare profile: D1 + R2 + KV + Queues + Cron + send_email + Images. */
export function cloudflare(config: CloudflareConfig = {}): CloudflarePlatformFactory {
  return {
    kind: "cloudflare",
    async create(env: CloudflareBindings): Promise<Platform> {
      const dbName = config.db ?? "DB"
      const d1 = env[dbName] as D1Database | undefined
      if (!d1) throw new Error(`D1 binding is not configured: ${dbName}`)
      const { database, sql } = openCloudflareDatabase(d1)

      const storage = createCloudflareStorage({
        bucket: env[config.storage ?? "MEDIA"] as R2Bucket | undefined,
        baseUrl: config.baseUrl,
        uploadSecret:
          config.uploadSecret ??
          (env.WA_UPLOAD_SECRET as string | undefined) ??
          (env.WA_ENCRYPTION_KEY as string | undefined)?.split(",")[0]?.trim(),
      })
      const cache = createCloudflareCache({
        kv: env[config.cache ?? "CACHE"] as KVNamespace | undefined,
      })
      const mailBinding =
        config.email === false ? undefined : (env[config.email ?? "EMAIL"] as SendEmail | undefined)
      const imagesBinding = env.IMAGES as ImagesBinding | undefined
      const aiBinding =
        config.ai === false ? undefined : (env[config.ai ?? "AI"] as AiRunner | undefined)
      const rateLimitBinding = env[config.rateLimit ?? "RATE_LIMIT"] as RateLimit | undefined

      const features: PlatformFeatures = {
        storage: Boolean(env[config.storage ?? "MEDIA"]),
        cache: Boolean(env[config.cache ?? "CACHE"]),
        queue: Boolean(env[config.queue ?? "JOBS"]),
        scheduler: true,
        mail: Boolean(mailBinding),
        images: Boolean(imagesBinding) || config.images === true,
        realtime: false,
        sandbox: Boolean(env[config.loader ?? "LOADER"]),
      }

      const { scheduler } = createCloudflareScheduler()

      return {
        db: database,
        storage,
        cache,
        queue: createCloudflareQueue({
          binding: env[config.queue ?? "JOBS"] as Queue | undefined,
        }),
        scheduler,
        mailer: createCloudflareMailer({
          binding: mailBinding,
          from: env.EMAIL_FROM as string | undefined,
        }),
        images: createCloudflareImages({ binding: imagesBinding }),
        ai: aiBinding ? { run: (model, input) => aiBinding.run(model, input) } : undefined,
        realtime: createCloudflareRealtime(),
        secrets: createCloudflareSecrets(env),
        clientIp: createCloudflareClientIp(),
        rateLimiter: createCloudflareRateLimiter({ binding: rateLimitBinding, sql }),
        features,
        async dispose(): Promise<void> {
          scheduler.stop()
        },
      }
    },
  }
}

export type { CloudflareBindings, ScheduledEventLike } from "./bindings.ts"
export { createCloudflareQueue } from "./queue.ts"
export { createCloudflareScheduler } from "./scheduler.ts"
