import { zValidator } from "@hono/zod-validator"
import { APIError } from "better-auth/api"
import { type Context, Hono, type MiddlewareHandler } from "hono"
import { z } from "zod"
import { CLIENT_IP_HEADER } from "../auth/better-auth.ts"
import type { AuthEnv } from "../auth/runtime.ts"
import { msg } from "../msg.ts"
import { fail } from "../responses.ts"

const AUTH_RATE_LIMIT = { limit: 20, windowMs: 60_000 }

const registerForm = z.object({
  name: z.string().min(1).max(200),
  email: z.string().min(1).max(254),
  password: z.string().min(1).max(1000),
  _return: z.string().max(2000).optional(),
})
const loginForm = z.object({
  email: z.string().min(1).max(254),
  password: z.string().min(1).max(1000),
  _return: z.string().max(2000).optional(),
})
const logoutForm = z.object({ _return: z.string().max(2000).optional() })

function isSameOriginPath(raw: string | undefined, base: string): raw is string {
  if (!raw?.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return false
  try {
    return new URL(raw, base).origin === new URL(base).origin
  } catch {
    return false
  }
}

function originOf(c: Context<AuthEnv>): string {
  return new URL(c.get("waAuth").siteUrl ?? c.req.url).origin
}

function safeReturn(raw: unknown, origin: string): string {
  return typeof raw === "string" && isSameOriginPath(raw, origin) ? raw : "/"
}

function redirect(
  c: Context<AuthEnv>,
  source: Headers | null,
  destination: string,
  status: string,
): Response {
  const response = c.redirect(`${destination}#wa-auth-${status}`, 303)
  if (source) {
    for (const cookie of source.getSetCookie()) response.headers.append("set-cookie", cookie)
  }
  return response
}

const sameOrigin: MiddlewareHandler<AuthEnv> = async (c, next) => {
  if (c.req.header("origin") !== originOf(c)) {
    return fail(c, 403, { code: "CSRF_REJECTED", message: msg("Cross-origin request rejected") })
  }
  await next()
}

async function rateLimited(
  c: Context<AuthEnv>,
  action: string,
  ip: string | null,
): Promise<boolean> {
  const limited = await c
    .get("waAuth")
    .platform.rateLimiter.limit(`site-auth:${action}:${ip ?? "unknown"}`, AUTH_RATE_LIMIT)
  return !limited.success
}

function authHeaders(c: Context<AuthEnv>, ip: string | null): Headers {
  const headers = new Headers(c.req.raw.headers)
  headers.delete(CLIENT_IP_HEADER)
  if (ip) headers.set(CLIENT_IP_HEADER, ip)
  return headers
}

function registerFailure(error: unknown): string {
  if (!(error instanceof APIError)) return "error"
  const code = error.body?.code
  if (code === "REGISTRATION_CLOSED") return "closed"
  if (code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" || code === "USER_ALREADY_EXISTS") {
    return "exists"
  }
  if (error.statusCode === 400 || error.statusCode === 422) return "invalid"
  return "error"
}

function loginFailure(error: unknown): string {
  if (!(error instanceof APIError)) return "error"
  return error.statusCode === 400 || error.statusCode === 401 || error.statusCode === 422
    ? "invalid"
    : "error"
}

/** Native HTML form sign-up / sign-in / sign-out for public site pages (no JS). */
export function siteAuthRoutes() {
  return new Hono<AuthEnv>()
    .post(
      "/site-auth/register",
      sameOrigin,
      zValidator("form", registerForm, (result, c) => {
        if (result.success) return undefined
        const raw = (result.data as { _return?: unknown } | undefined)?._return
        return c.redirect(
          `${safeReturn(raw, originOf(c as Context<AuthEnv>))}#wa-auth-invalid`,
          303,
        )
      }),
      async (c) => {
        const form = c.req.valid("form")
        const destination = safeReturn(form._return, originOf(c))
        const platform = c.get("waAuth").platform
        const ip = platform.clientIp.from(c.req.raw.headers)
        if (await rateLimited(c, "register", ip)) {
          return redirect(c, null, destination, "limited")
        }
        let source: Headers | null = null
        let status = "error"
        try {
          const auth = await c.get("waAuth").auth()
          const result = await auth.api.signUpEmail({
            body: { name: form.name, email: form.email, password: form.password },
            headers: authHeaders(c, ip),
            returnHeaders: true,
          })
          source = result.headers
          status = "registered"
        } catch (error) {
          status = registerFailure(error)
        }
        return redirect(c, source, destination, status)
      },
    )
    .post(
      "/site-auth/login",
      sameOrigin,
      zValidator("form", loginForm, (result, c) => {
        if (result.success) return undefined
        const raw = (result.data as { _return?: unknown } | undefined)?._return
        return c.redirect(
          `${safeReturn(raw, originOf(c as Context<AuthEnv>))}#wa-auth-invalid`,
          303,
        )
      }),
      async (c) => {
        const form = c.req.valid("form")
        const destination = safeReturn(form._return, originOf(c))
        const platform = c.get("waAuth").platform
        const ip = platform.clientIp.from(c.req.raw.headers)
        if (await rateLimited(c, "login", ip)) {
          return redirect(c, null, destination, "limited")
        }
        let source: Headers | null = null
        let status = "error"
        try {
          const auth = await c.get("waAuth").auth()
          const result = await auth.api.signInEmail({
            body: { email: form.email, password: form.password },
            headers: authHeaders(c, ip),
            returnHeaders: true,
          })
          source = result.headers
          status = "signed-in"
        } catch (error) {
          status = loginFailure(error)
        }
        return redirect(c, source, destination, status)
      },
    )
    .post(
      "/site-auth/logout",
      sameOrigin,
      zValidator("form", logoutForm, (result, c) => {
        if (result.success) return undefined
        return c.redirect(`/#wa-auth-signed-out`, 303)
      }),
      async (c) => {
        const form = c.req.valid("form")
        const destination = safeReturn(form._return, originOf(c))
        const platform = c.get("waAuth").platform
        const ip = platform.clientIp.from(c.req.raw.headers)
        let source: Headers | null = null
        try {
          const auth = await c.get("waAuth").auth()
          const result = await auth.api.signOut({
            headers: authHeaders(c, ip),
            returnHeaders: true,
          })
          source = result.headers
        } catch {
          source = null
        }
        return redirect(c, source, destination, "signed-out")
      },
    )
}
