// Admin page helpers: session guard, service context and in-process calls to the auth API.
import {
  ADMIN_ACCESS_CAPABILITY,
  type AdminManifest,
  type AuthState,
  getManifest,
  resolveSession,
  type ServiceContext,
} from "@wa/core"
import type { AstroGlobal } from "astro"
import { getWa } from "./wa"

export interface AdminContext {
  state: AuthState
  ctx: ServiceContext
  manifest: AdminManifest
}

/** Redirects to login without a session and to the 403 view without `capability`. */
export async function requireAdmin(
  Astro: AstroGlobal,
  capability: string = ADMIN_ACCESS_CAPABILITY,
): Promise<AdminContext | Response> {
  const { platform, hooks, auth } = await getWa()
  const state = await resolveSession(auth, Astro.request.headers)
  if (!state) {
    const back = Astro.url.pathname + Astro.url.search
    return Astro.redirect(`/wa-admin/login?redirect_to=${encodeURIComponent(back)}`)
  }
  if (!state.capabilities.has(ADMIN_ACCESS_CAPABILITY) || !state.capabilities.has(capability)) {
    return Astro.redirect("/wa-admin/forbidden")
  }
  const ctx: ServiceContext = {
    platform,
    hooks,
    user: { id: state.user.id, role: state.user.role, capabilities: state.capabilities },
    origin: { source: "api" },
  }
  return { state, ctx, manifest: await getManifest(ctx, state.user) }
}

/**
 * Calls a `/wa-api/auth/*` endpoint in process with the browser's headers, so the
 * core CSRF, origin and rate-limit rules apply exactly as for a script call.
 */
export async function callAuthApi(
  request: Request,
  path: string,
  body: Record<string, unknown>,
): Promise<Response> {
  const { app } = await getWa()
  const headers = new Headers(request.headers)
  headers.set("content-type", "application/json")
  headers.set("x-wa-request", "1")
  headers.delete("content-length")
  const url = new URL(`/wa-api/auth${path}`, request.url)
  return app.fetch(new Request(url, { method: "POST", headers, body: JSON.stringify(body) }))
}

/** A 303 redirect that carries the auth API's `Set-Cookie` headers. */
export function redirectWithCookies(from: Response, location: string): Response {
  const headers = new Headers({ location })
  for (const cookie of from.headers.getSetCookie()) headers.append("set-cookie", cookie)
  return new Response(null, { status: 303, headers })
}

/** Only same-site admin paths are valid `redirect_to` targets. */
export function safeRedirect(target: string | null): string {
  return target?.startsWith("/wa-admin") && !target.startsWith("//") ? target : "/wa-admin"
}
