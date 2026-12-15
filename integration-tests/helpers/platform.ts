// Test platform: the target's real database plus the node rate limiter, client IP and
// secrets adapters. Ports the auth tests never touch throw when used.
import { randomBytes } from "node:crypto"
import type { MailMessage, ObjectStorage, Platform } from "@wa/platform"
import { createNodeClientIp } from "../../packages/platform/src/node/client-ip.ts"
import { createMemoryRateLimiter } from "../../packages/platform/src/node/rate-limiter-memory.ts"
import { createNodeSecrets } from "../../packages/platform/src/node/secrets.ts"
import type { TestDb } from "./targets"

export interface TestPlatform {
  platform: Platform
  /** Messages the mailer accepted (only when mail is enabled). */
  sent: MailMessage[]
}

function unavailable<T extends object>(name: string): T {
  return new Proxy({} as T, {
    get(_target, property) {
      if (typeof property === "symbol" || property === "then") return undefined
      throw new Error(`test platform: ${name}.${property} is not available`)
    },
  })
}

export interface TestPlatformOptions {
  mail?: boolean
  /** Extra secrets for provider tests (e.g. `WA_AI_9ROUTER_KEY`). */
  secrets?: Record<string, string>
  /** Rate limiter clock; pin it so fixed-window tests never straddle a boundary. */
  now?: () => number
  /** Object storage (for example a local temp dir); unavailable when absent. */
  storage?: ObjectStorage
}

export function testPlatform(db: TestDb, options: TestPlatformOptions = {}): TestPlatform {
  const sent: MailMessage[] = []
  const platform: Platform = {
    db: db.database,
    storage: options.storage ?? unavailable("storage"),
    cache: unavailable("cache"),
    queue: unavailable("queue"),
    scheduler: unavailable("scheduler"),
    images: unavailable("images"),
    realtime: unavailable("realtime"),
    mailer: {
      async send(message) {
        if (!options.mail) throw new Error("mail is disabled")
        sent.push(message)
        return { id: `test-${sent.length}` }
      },
    },
    // A fresh random secret per platform; nothing is hard-coded.
    secrets: createNodeSecrets({
      env: { ...(options.secrets ?? {}), WA_AUTH_SECRET: randomBytes(32).toString("hex") },
    }),
    clientIp: createNodeClientIp({ trustedProxyHeaders: ["x-forwarded-for"] }),
    rateLimiter: createMemoryRateLimiter({ now: options.now }),
    features: {
      storage: Boolean(options.storage),
      cache: false,
      queue: false,
      scheduler: false,
      mail: Boolean(options.mail),
      images: false,
      realtime: false,
      sandbox: false,
    },
  }
  return { platform, sent }
}
