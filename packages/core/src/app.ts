import type { Platform } from "@wa/platform"
import { Hono } from "hono"
import { fail, ok } from "./responses.ts"

export type ProfileName = "node" | "cloudflare" | "bun" | "docker"

export interface HealthPayload {
  status: "ok"
  profile: ProfileName
  features: Platform["features"]
}

/** Known non-param routes, used to answer 405 instead of 404 for a wrong method. */
const routeTable: Record<string, ReadonlySet<string>> = {
  "/wa-api/health": new Set(["GET", "HEAD"]),
}

function resolveProfile(
  platform: Platform,
  profile: ProfileName | (() => ProfileName) | undefined,
): ProfileName {
  if (typeof profile === "function") return profile()
  if (profile) return profile
  return "node"
}

/**
 * Builds the Hono application served at `/wa-api`.
 * The platform is resolved by the caller so the same app runs on every profile.
 */
export function createApp(platform: Platform, profile?: ProfileName | (() => ProfileName)): Hono {
  const app = new Hono({ strict: false }).basePath("/wa-api")

  app.get("/health", (c) => {
    const payload: HealthPayload = {
      status: "ok",
      profile: resolveProfile(platform, profile),
      features: platform.features,
    }
    return ok(c, payload)
  })

  app.notFound((c) => {
    const allowed = routeTable[c.req.path]
    if (allowed && !allowed.has(c.req.method)) {
      return fail(c, 405, { code: "METHOD_NOT_ALLOWED", message: "Method not allowed" })
    }
    return fail(c, 404, { code: "NOT_FOUND", message: "Not found" })
  })

  app.onError((error, c) => {
    const cause =
      error instanceof Error ? error : new Error(String((error as { cause?: unknown }).cause))
    console.error(`wa-api error: ${cause.message}`)
    return fail(c, 500, { code: "INTERNAL_ERROR", message: "Internal server error" })
  })

  return app
}
