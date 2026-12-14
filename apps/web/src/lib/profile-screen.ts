// Users → Profile (docs/06 §9): own fields, new password, other sessions and application
// passwords. Password, session and token changes go through the `/wa-api` routes in process.
import {
  getProfile,
  type ProfileInput,
  ServiceError,
  TOKEN_SCOPES,
  type UserView,
  updateProfile,
} from "@wa/core"
import { msg } from "@wa/i18n"
import type { AstroGlobal } from "astro"
import { type AdminContext, adminI18n, callApi, requireAdmin } from "./admin"

export const PROFILE = "/wa-admin/profile"

/** Scopes offered as checkboxes; `full` is the separate "Full access" box. */
export const SCOPE_CHOICES = TOKEN_SCOPES.filter((scope) => scope !== "full").map((scope) => ({
  value: scope,
  label: scope === "seo" ? "SEO" : scope[0]?.toUpperCase() + scope.slice(1),
}))

export interface TokenRow {
  id: string
  name: string
  scopes: string[]
  createdAt: string
  lastUsedAt: string | null
}

export interface ProfileScreen {
  admin: AdminContext
  user: UserView
  tokens: TokenRow[]
  notice: { kind: "success" | "error"; message: string } | null
  errors: Record<string, string>
  /** The new application password, shown once. */
  created: { name: string; token: string } | null
}

/** Form field names of the profile fields. */
export function readProfileForm(form: FormData): ProfileInput {
  const text = (key: string) => String(form.get(key) ?? "").trim()
  return {
    firstName: text("first_name"),
    lastName: text("last_name"),
    nickname: text("nickname"),
    displayName: text("display_name"),
    email: text("email"),
    url: text("url"),
    bio: text("description"),
    locale: text("locale"),
    adminColor: text("admin_color") as ProfileInput["adminColor"],
    adminBarFront: form.get("admin_bar_front") === "1",
  }
}

/** API field names → form names, for per-field messages. */
export function formErrors(error: ServiceError): Record<string, string> {
  const names: Record<string, string> = { bio: "description", newPassword: "pass1" }
  const out: Record<string, string> = {}
  for (const [key, message] of Object.entries(error.fields ?? {})) {
    out[names[key] ?? key.replace(/[A-Z]/g, (char) => `_${char.toLowerCase()}`)] = message
  }
  return out
}

/** Calls a `/wa-api` route and returns `data`, or throws its error as a ServiceError. */
async function api<T>(
  Astro: AstroGlobal,
  method: string,
  path: string,
  body?: Record<string, unknown>,
): Promise<T> {
  const response = await callApi(Astro.request, method, path, body)
  const envelope = (await response.json()) as {
    data?: T
    error?: { code: string; message: string; fields?: Record<string, string> }
  }
  if (response.ok) return envelope.data as T
  const error = envelope.error ?? { code: "INTERNAL_ERROR", message: "Something went wrong." }
  throw new ServiceError(response.status, error.code, error.message, error.fields)
}

async function applyPost(Astro: AstroGlobal, admin: AdminContext, form: FormData) {
  const op = String(form.get("do") ?? "")
  if (op === "sessions") {
    await api(Astro, "POST", "/me/sessions/revoke-others")
    return { message: msg("You are now logged out everywhere else.") }
  }
  if (op === "token-revoke") {
    await api(Astro, "DELETE", `/api-tokens/${encodeURIComponent(String(form.get("id") ?? ""))}`)
    return { message: msg("Application password revoked.") }
  }
  if (op === "token-create") {
    const name = String(form.get("token_name") ?? "").trim()
    const scopes = form.get("full_access") === "1" ? ["full"] : form.getAll("scopes").map(String)
    if (!name) throw new ServiceError(422, "VALIDATION_ERROR", msg("Enter an application name."))
    if (scopes.length === 0)
      throw new ServiceError(422, "VALIDATION_ERROR", msg("Choose at least one scope."))
    const made = await api<{ token: string }>(Astro, "POST", "/api-tokens", { name, scopes })
    return { message: msg("Application password created."), created: { name, token: made.token } }
  }
  const pass1 = String(form.get("pass1") ?? "")
  if (pass1) {
    if (pass1 !== String(form.get("pass2") ?? "")) {
      const message = msg("The passwords do not match.")
      throw new ServiceError(422, "VALIDATION_ERROR", message, { pass2: message })
    }
    const currentPassword = String(form.get("current_pass") ?? "")
    await api(Astro, "POST", "/me/password", { currentPassword, newPassword: pass1 })
  }
  await updateProfile(admin.ctx, readProfileForm(form))
  return { message: msg("Profile updated.") }
}

export async function loadProfile(Astro: AstroGlobal): Promise<ProfileScreen | Response> {
  const admin = await requireAdmin(Astro, null)
  if (admin instanceof Response) return admin
  let notice: ProfileScreen["notice"] = null
  let errors: Record<string, string> = {}
  let created: ProfileScreen["created"] = null
  if (Astro.request.method === "POST") {
    try {
      const done = await applyPost(Astro, admin, await Astro.request.formData())
      notice = { kind: "success", message: done.message }
      created = done.created ?? null
      // A changed language applies to this response already.
      admin.i18n = await adminI18n(Astro, admin.state.user.id)
    } catch (error) {
      if (!(error instanceof ServiceError)) throw error
      errors = formErrors(error)
      notice = { kind: "error", message: Object.values(error.fields ?? {})[0] ?? error.message }
      Astro.response.status = error.status
    }
  }
  const user = await getProfile(admin.ctx)
  const tokens = await api<TokenRow[]>(Astro, "GET", "/api-tokens")
  return { admin, user, tokens, notice, errors, created }
}
