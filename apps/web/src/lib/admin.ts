// Admin page helpers: session guard, service context and in-process calls to the auth API.
import {
  ADMIN_ACCESS_CAPABILITY,
  type AdminManifest,
  type AuthState,
  getAdminLocalePrefs,
  getManifest,
  providerRegistryFor,
  resolveSession,
  type ServiceContext,
} from "@wa/core"
import { createI18n, resolveLocale, type WaI18n } from "@wa/i18n"
import type { AstroGlobal } from "astro"
import { isSameOriginPath } from "./safe-return"
import { getWa } from "./wa"

export interface AdminContext {
  state: AuthState
  ctx: ServiceContext
  manifest: AdminManifest
  i18n: WaI18n
}

/**
 * Picks the admin language (user meta, site language, `Accept-Language`, English) and stores
 * it in `locals.waI18n`, where the shell, `<html lang dir>` and screens read it.
 */
export async function adminI18n(Astro: AstroGlobal, userId?: string): Promise<WaI18n> {
  const { platform } = await getWa()
  const prefs = await getAdminLocalePrefs({ platform }, userId)
  const acceptLanguage = Astro.request.headers.get("accept-language")
  const i18n = createI18n(resolveLocale({ ...prefs, acceptLanguage }))
  Astro.locals.waI18n = i18n
  return i18n
}

/** Redirects to login without a session and to the 403 view without `capability`. */
export async function requireAdmin(
  Astro: AstroGlobal,
  capability: string | null = ADMIN_ACCESS_CAPABILITY,
): Promise<AdminContext | Response> {
  const { platform, hooks, auth } = await getWa()
  const state = await resolveSession(auth, Astro.request.headers)
  if (!state) {
    const back = Astro.url.pathname + Astro.url.search
    return Astro.redirect(`/wa-admin/login?redirect_to=${encodeURIComponent(back)}`)
  }
  // `null`: any signed-in user (Profile), even without admin access.
  const allowed =
    capability === null ||
    (state.capabilities.has(ADMIN_ACCESS_CAPABILITY) && state.capabilities.has(capability))
  if (!allowed) {
    return Astro.redirect("/wa-admin/forbidden")
  }
  const ctx: ServiceContext = {
    platform,
    hooks,
    providers: providerRegistryFor(platform).bind(platform).providers,
    user: { id: state.user.id, role: state.user.role, capabilities: state.capabilities },
    origin: { source: "api" },
  }
  const i18n = await adminI18n(Astro, state.user.id)
  return { state, ctx, manifest: await getManifest(ctx, state.user), i18n }
}

/**
 * Calls a `/wa-api` route in process with the browser's headers, so the core
 * guards, CSRF, origin and rate-limit rules apply exactly as for a script call.
 */
export async function callApi(
  request: Request,
  method: string,
  path: string,
  body?: Record<string, unknown>,
): Promise<Response> {
  const { app } = await getWa()
  const headers = new Headers(request.headers)
  headers.delete("content-type")
  headers.delete("content-length")
  if (body) headers.set("content-type", "application/json")
  headers.set("x-wa-request", "1")
  const url = new URL(`/wa-api${path}`, request.url)
  const init = { method, headers, body: body ? JSON.stringify(body) : undefined }
  return app.fetch(new Request(url, init))
}

/** POSTs to a `/wa-api/auth/*` endpoint through `callApi`. */
export function callAuthApi(
  request: Request,
  path: string,
  body: Record<string, unknown>,
): Promise<Response> {
  return callApi(request, "POST", `/auth${path}`, body)
}

/** A 303 redirect that carries the auth API's `Set-Cookie` headers. */
export function redirectWithCookies(from: Response, location: string): Response {
  const headers = new Headers({ location })
  for (const cookie of from.headers.getSetCookie()) headers.append("set-cookie", cookie)
  return new Response(null, { status: 303, headers })
}

/** Only same-site admin paths are valid `redirect_to` targets. */
export function safeRedirect(target: string | null): string {
  return target?.startsWith("/wa-admin") && isSameOriginPath(target, "http://admin.local")
    ? target
    : "/wa-admin"
}

/** A stored UTC timestamp as a date (and time) in the admin language, e.g. `13 Ara 2026 16:39`. */
export function formatDate(iso: string, dateLocale: string, withTime = false): string {
  return new Intl.DateTimeFormat(dateLocale, {
    dateStyle: "medium",
    ...(withTime ? { timeStyle: "short" } : {}),
    timeZone: "UTC",
  }).format(new Date(iso))
}
