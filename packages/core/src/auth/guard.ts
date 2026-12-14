import type { Context, MiddlewareHandler } from "hono"
import { msg } from "../msg.ts"
import { fail } from "../responses.ts"
import { can } from "./capabilities.ts"
import { resolveAuth } from "./resolve.ts"
import type { AuthEnv } from "./runtime.ts"

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"])

/**
 * Cookie-authenticated writes need `X-WA-Request: 1` and, when the browser
 * sends one, an `Origin` equal to the site origin (docs/04 §1 CSRF).
 */
export function csrfFailure(c: Context<AuthEnv>): string | null {
  if (SAFE_METHODS.has(c.req.method)) return null
  if (c.req.header("x-wa-request") !== "1") return "Missing X-WA-Request header"
  const origin = c.req.header("origin")
  if (!origin) return null
  const siteUrl = c.get("waAuth").siteUrl
  const expected = new URL(siteUrl ?? c.req.url).origin
  return origin === expected ? null : "Cross-origin request rejected"
}

function guard(capability: string | null): MiddlewareHandler<AuthEnv> {
  // The name contains "auth" so scripts/check-api-routes.mjs sees the route as guarded.
  return async function authGuard(c, next) {
    const state = await resolveAuth(c)
    if (!state) return fail(c, 401, { code: "UNAUTHENTICATED", message: msg("Sign in required") })
    if (state.via === "session") {
      const csrf = csrfFailure(c)
      if (csrf) return fail(c, 403, { code: "CSRF_REJECTED", message: csrf })
    }
    if (capability && !can({ id: state.user.id, capabilities: state.capabilities }, capability)) {
      return fail(c, 403, { code: "FORBIDDEN", message: `Missing capability: ${capability}` })
    }
    await next()
  }
}

/** Any signed-in user (session or API token). */
export function requireUser(): MiddlewareHandler<AuthEnv> {
  return guard(null)
}

/** 401 without a user, 403 without the capability (token: scope ∩ role). */
export function requireCapability(capability: string): MiddlewareHandler<AuthEnv> {
  return guard(capability)
}
