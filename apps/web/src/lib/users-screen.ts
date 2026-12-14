// All Users screen (docs/06 §9): URL state, bulk role change, row password reset and notices.
import {
  changeUserRoles,
  listRoles,
  listUsers,
  type RoleInfo,
  ServiceError,
  sendPasswordReset,
  type UserPage,
  userListSchema,
} from "@wa/core"
import { msg } from "@wa/i18n"
import type { AstroGlobal } from "astro"
import { type AdminContext, requireAdmin } from "./admin"

export const USERS = "/wa-admin/users"

export interface UsersState {
  role: string
  s: string
  page: number
}

export interface Notice {
  kind: "success" | "error"
  message: string
  /** A one-time password reset link to hand over (no mail provider). */
  link?: string
}

export interface UsersScreen {
  admin: AdminContext
  state: UsersState
  result: UserPage
  roles: RoleInfo[]
  notice: Notice | null
}

export function readUsersState(params: URLSearchParams): UsersState {
  const parsed = userListSchema.safeParse({
    role: params.get("role") || undefined,
    s: params.get("s")?.trim().slice(0, 200) || undefined,
    page: params.get("paged") || undefined,
  })
  const query = parsed.success ? parsed.data : userListSchema.parse({})
  return { role: query.role ?? "", s: query.s ?? "", page: query.page }
}

/** The list URL for `state` with `change` applied; other changes reset the page. */
export function usersHref(state: UsersState, change: Partial<UsersState> = {}): string {
  const next = { ...state, ...change }
  if (change.page === undefined) next.page = 1
  const params = new URLSearchParams()
  if (next.role) params.set("role", next.role)
  if (next.s) params.set("s", next.s)
  if (next.page > 1) params.set("paged", String(next.page))
  const query = params.toString()
  return query ? `${USERS}?${query}` : USERS
}

const invalid = (message: string) => new ServiceError(422, "VALIDATION_ERROR", message)

/** A POST either redirects (role change, delete confirm) or yields a notice (password reset). */
async function applyPost(
  Astro: AstroGlobal,
  admin: AdminContext,
  back: string,
): Promise<Response | Notice> {
  const form = await Astro.request.formData()
  const [rowAction, rowId] = String(form.get("row_action") ?? "").split(":")
  if (rowAction === "reset" && rowId) {
    const result = await sendPasswordReset(admin.ctx, rowId, { origin: Astro.url.origin })
    return result.link
      ? {
          kind: "success",
          message: msg("No mail provider is configured. Give the user this one-time link:"),
          link: result.link,
        }
      : { kind: "success", message: msg("Password reset link sent.") }
  }
  const ids = form.getAll("ids").map(String).filter(Boolean)
  if (ids.length === 0) throw invalid(msg("Select at least one user."))
  if (form.get("change_role") === "1") {
    const role = String(form.get("new_role") ?? "")
    if (!role) throw invalid(msg("Choose a role."))
    const done = await changeUserRoles(admin.ctx, { ids, role })
    return Astro.redirect(`${back}${back.includes("?") ? "&" : "?"}changed=${done.count}`, 303)
  }
  if (form.get("action") === "delete") {
    return Astro.redirect(`${USERS}/${ids.map(encodeURIComponent).join(",")}/delete`, 303)
  }
  throw invalid(msg("Choose a bulk action."))
}

function doneNotice(params: URLSearchParams, t: AdminContext["i18n"]["t"]): Notice | null {
  const count = (key: string) => Number(params.get(key))
  if (params.get("added") === "1") return { kind: "success", message: t("New user created.") }
  if (count("changed") > 0) return { kind: "success", message: t("Changed roles.") }
  const deleted = count("deleted")
  if (deleted > 0) {
    return {
      kind: "success",
      message: t("{count, plural, one {User deleted.} other {# users deleted.}}", {
        count: deleted,
      }),
    }
  }
  return null
}

/** Loads the list, or returns the redirect to send instead. */
export async function loadUsers(Astro: AstroGlobal): Promise<UsersScreen | Response> {
  const admin = await requireAdmin(Astro, "users:list")
  if (admin instanceof Response) return admin
  const state = readUsersState(Astro.url.searchParams)
  let notice = doneNotice(Astro.url.searchParams, admin.i18n.t)
  if (Astro.request.method === "POST") {
    try {
      const outcome = await applyPost(Astro, admin, usersHref(state, { page: state.page }))
      if (outcome instanceof Response) return outcome
      notice = outcome
    } catch (error) {
      if (!(error instanceof ServiceError)) throw error
      notice = { kind: "error", message: Object.values(error.fields ?? {})[0] ?? error.message }
      Astro.response.status = error.status
    }
  }
  const result = await listUsers(admin.ctx, {
    role: state.role || undefined,
    s: state.s || undefined,
    page: state.page,
  })
  return { admin, state, result, roles: await listRoles(admin.ctx), notice }
}

/** "First Last", or an em dash when neither is set. */
export function fullName(first: string, last: string): string {
  return [first, last].filter(Boolean).join(" ") || "—"
}

/** Choices for "Display name publicly as", built from the names. */
export function displayNameChoices(user: {
  username: string
  nickname: string
  firstName: string
  lastName: string
  displayName: string
}): string[] {
  const { firstName: first, lastName: last } = user
  const choices = [user.displayName, user.username, user.nickname, first, last]
  if (first && last) choices.push(`${first} ${last}`, `${last} ${first}`)
  return [...new Set(choices.filter(Boolean))]
}
