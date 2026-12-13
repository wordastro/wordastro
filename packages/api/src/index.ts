import { createApp, type ProfileName } from "@wa/core"
import type { Platform } from "@wa/platform"
import type { CloudflareBindings } from "@wa/platform/cloudflare"
import type { ExecutionContext } from "hono"

interface ActivePlatform {
  platform: Platform
  profile: ProfileName
}

let active: ActivePlatform | null = null

/** The app is built once; platform access is deferred to request time. */
const platformProxy = new Proxy({} as Platform, {
  get(_target, property) {
    if (typeof property === "symbol") return undefined
    if (!active) throw new Error("platform is not initialized for this request")
    const source = active.platform as unknown as Record<PropertyKey, unknown>
    return source[property]
  },
})

const app = createApp(platformProxy, () => active?.profile ?? "node")
const dispatch = app.fetch.bind(app)

let nodePlatform: ActivePlatform | null = null
let cloudflarePlatform: Promise<ActivePlatform> | null = null

/**
 * Health reports features only, so the node profile is represented without
 * opening SQLite at import time. The Hono CLI bundles the app with esbuild;
 * loading the native libSQL binding there fails. Real node servers (Astro)
 * build the platform through apps/web/wa.config.ts instead.
 */
function selectNode(): ActivePlatform {
  nodePlatform ??= {
    profile: "node",
    platform: new Proxy({} as Platform, {
      get(_target, property) {
        if (property === "features") {
          return {
            storage: true,
            cache: true,
            queue: true,
            scheduler: true,
            mail: false,
            images: false,
            realtime: false,
            sandbox: false,
          }
        }
        if (property === "dispose") return async () => {}
        throw new Error("the node platform is not initialized in the Hono CLI bundle")
      },
    }),
  }
  return nodePlatform
}

function selectCloudflare(env: CloudflareBindings): Promise<ActivePlatform> {
  cloudflarePlatform ??= import("@wa/platform/cloudflare")
    .then(({ cloudflare }) =>
      cloudflare({
        db: "DB",
        storage: "MEDIA",
        cache: "CACHE",
      }),
    )
    .then((factory) => factory.create(env))
    .then((platform) => ({ platform, profile: "cloudflare" as const }))
  return cloudflarePlatform
}

async function selectPlatform(env: unknown): Promise<ActivePlatform> {
  const bindings = env as CloudflareBindings | undefined
  if (bindings && typeof bindings === "object" && bindings.DB) return selectCloudflare(bindings)
  return selectNode()
}

app.fetch = (async (request: Request, env?: unknown, ctx?: ExecutionContext) => {
  active = await selectPlatform(env)
  try {
    return await dispatch(request, env as never, ctx as never)
  } finally {
    active = null
  }
}) as typeof app.fetch

export default app
