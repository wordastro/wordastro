import { createSqliteCache } from "../shared/sqlite-cache.ts"
import { createSqliteRateLimiter } from "../shared/sqlite-rate-limiter.ts"
import type { Platform, PlatformFeatures } from "../types/platform.ts"
import { createMemoryCache } from "./cache-memory.ts"
import { createNodeClientIp } from "./client-ip.ts"
import { openNodeDatabase } from "./database.ts"
import { createNodeImageTransformer, loadSharp } from "./image-transformer.ts"
import { createSmtpMailer } from "./mailer.ts"
import { createNodeQueue } from "./queue.ts"
import { createMemoryRateLimiter } from "./rate-limiter-memory.ts"
import { createNodeRealtime } from "./realtime.ts"
import { createNodeScheduler } from "./scheduler.ts"
import { createNodeSecrets } from "./secrets.ts"
import { createLocalStorage, type LocalStorageOptions } from "./storage-local.ts"
import { createS3Storage, type S3StorageOptions } from "./storage-s3.ts"

export interface NodeConfig {
  /** `file:` or `libsql://` URL. */
  db: { url: string; authToken?: string }
  storage: LocalStorageOptions | S3StorageOptions
  cache?: { kind: "memory"; maxEntries?: number } | { kind: "sqlite" }
  rateLimit?: { kind: "memory" } | { kind: "sqlite" }
  /** `false` disables mail; SMTP settings are read from `EMAIL_SMTP_*` environment variables. */
  mail?: { kind: "smtp"; from?: string } | false
  images?: boolean
  sandbox?: "workerd" | false
  timezone?: string
  trustedProxyHeaders?: string[]
  uploadSecret?: string
  env?: Record<string, string | undefined>
}

export interface NodePlatformFactory {
  readonly kind: "node"
  create(): Promise<Platform>
}

/** Node/Bun/Docker profile: libSQL + local disk/S3 + SQLite. */
export function node(config: NodeConfig): NodePlatformFactory {
  return {
    kind: "node",
    async create(): Promise<Platform> {
      const env = config.env ?? process.env
      const { database, sql } = await openNodeDatabase(config.db)
      const sharp = config.images === false ? null : await loadSharp()
      const uploadSecret =
        config.uploadSecret ?? env.WA_UPLOAD_SECRET ?? env.WA_ENCRYPTION_KEY?.split(",")[0]?.trim()

      const storage =
        config.storage.kind === "s3"
          ? createS3Storage(config.storage)
          : createLocalStorage({ ...config.storage, uploadSecret: uploadSecret ?? undefined })

      const cache =
        config.cache?.kind === "sqlite"
          ? createSqliteCache(sql)
          : createMemoryCache({ maxEntries: config.cache?.maxEntries })

      const rateLimiter =
        config.rateLimit?.kind === "sqlite"
          ? createSqliteRateLimiter(sql)
          : createMemoryRateLimiter()

      const smtp = {
        host: env.EMAIL_SMTP_HOST,
        port: env.EMAIL_SMTP_PORT ? Number(env.EMAIL_SMTP_PORT) : undefined,
        secure: env.EMAIL_SMTP_SECURE === undefined ? undefined : env.EMAIL_SMTP_SECURE === "true",
        user: env.EMAIL_SMTP_USER,
        pass: env.EMAIL_SMTP_PASS,
        from: config.mail === false ? env.EMAIL_FROM : (config.mail?.from ?? env.EMAIL_FROM),
      }
      const mailer = createSmtpMailer(smtp)
      const features: PlatformFeatures = {
        storage: true,
        cache: true,
        queue: true,
        scheduler: true,
        mail: config.mail !== false && Boolean(smtp.host),
        images: sharp !== null,
        realtime: false,
        sandbox: Boolean(config.sandbox),
      }

      const scheduler = createNodeScheduler()

      return {
        db: database,
        storage,
        cache,
        queue: createNodeQueue({ sql }),
        scheduler,
        mailer,
        images: createNodeImageTransformer(sharp),
        realtime: createNodeRealtime(),
        secrets: createNodeSecrets({ env }),
        clientIp: createNodeClientIp({ trustedProxyHeaders: config.trustedProxyHeaders }),
        rateLimiter,
        features,
        async dispose(): Promise<void> {
          scheduler.stop()
          await database.close()
        },
      }
    },
  }
}

export type { LocalStorageOptions, S3StorageOptions }
