import { Hono } from "hono"
import { CLIENT_IP_HEADER } from "../auth/better-auth.ts"
import { csrfFailure } from "../auth/guard.ts"
import { authRateLimit } from "../auth/rate-limit.ts"
import type { AuthEnv } from "../auth/runtime.ts"
import { msg } from "../msg.ts"
import { fail } from "../responses.ts"

const AUTH_PREFIX = "/wa-api/auth"

/** Better Auth under `/wa-api/auth/*` behind mail gating, rate limits and CSRF (docs/04 §1). */
export function authRoutes() {
  return new Hono<AuthEnv>().on(["GET", "POST"], "/auth/*", async (c) => {
    const runtime = c.get("waAuth")
    const path = c.req.path.slice(AUTH_PREFIX.length)
    if (path.startsWith("/sign-in/magic-link") && !runtime.platform.features.mail) {
      return fail(c, 503, {
        code: "FEATURE_DISABLED",
        message: msg("Magic link sign-in needs a configured mail provider"),
      })
    }
    const csrf = csrfFailure(c)
    if (csrf) return fail(c, 403, { code: "CSRF_REJECTED", message: csrf })

    const ip = runtime.platform.clientIp.from(c.req.raw.headers)
    const limited = await authRateLimit(c, path, ip)
    if (limited) return limited

    // Better Auth reads the client IP only from the header the app controls.
    const headers = new Headers(c.req.raw.headers)
    headers.delete(CLIENT_IP_HEADER)
    if (ip) headers.set(CLIENT_IP_HEADER, ip)
    const auth = await runtime.auth()
    const response = await auth.handler(new Request(c.req.raw, { headers }))
    return SESSION_ISSUING.test(path) ? withoutBodyToken(response) : response
  })
}

/** Sign-in and sign-up answers that carry the session token in their JSON body. */
const SESSION_ISSUING = /^\/(sign-in|sign-up)\//

/**
 * The session token lives only in the HttpOnly cookie; Better Auth also puts it
 * in the JSON body, where page scripts could read it, so it is removed there.
 */
async function withoutBodyToken(response: Response): Promise<Response> {
  if (!response.headers.get("content-type")?.includes("application/json")) return response
  const body: unknown = await response.json()
  if (body && typeof body === "object" && "token" in body) delete body.token
  const headers = new Headers(response.headers)
  headers.delete("content-length")
  return new Response(JSON.stringify(body), { status: response.status, headers })
}
