import { zValidator } from "@hono/zod-validator"
import { APIError } from "better-auth/api"
import { type Context, Hono, type MiddlewareHandler } from "hono"
import { z } from "zod"
import { requireUser } from "../auth/guard.ts"
import { resolveAuth } from "../auth/resolve.ts"
import type { AuthEnv } from "../auth/runtime.ts"
import type { HookEngine } from "../hooks/engine.ts"
import { msg } from "../msg.ts"
import { fail, ok } from "../responses.ts"
import { PASSWORD_MAX_LENGTH, passwordProblem } from "../services/user-password.ts"
import { getProfile, profileSchema, updateProfile } from "../services/user-write.ts"
import { invalidInput, serviceContext } from "./service-context.ts"

const passwordSchema = z.object({
  currentPassword: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  newPassword: z.string().min(1).max(PASSWORD_MAX_LENGTH),
})

/** Password and session changes need the browser session; an API token cannot make them. */
const sessionOnly: MiddlewareHandler<AuthEnv> = async function authSessionOnly(c, next) {
  const state = await resolveAuth(c)
  if (state?.via !== "session") {
    return fail(c, 403, {
      code: "FORBIDDEN",
      message: msg("Only a signed-in browser session may do this"),
    })
  }
  await next()
}

const authApi = async (c: Context<AuthEnv>) => (await c.get("waAuth").auth()).api

/** Users → Profile for the caller (docs/06 §9): fields, password, other sessions. */
export function profileRoutes(hooks: HookEngine) {
  return new Hono<AuthEnv>()
    .get("/me/profile", requireUser(), async (c) =>
      ok(c, await getProfile(await serviceContext(c, hooks))),
    )
    .patch(
      "/me/profile",
      requireUser(),
      zValidator("json", profileSchema, invalidInput),
      async (c) => ok(c, await updateProfile(await serviceContext(c, hooks), c.req.valid("json"))),
    )
    .post(
      "/me/password",
      requireUser(),
      sessionOnly,
      zValidator("json", passwordSchema, invalidInput),
      async (c) => {
        const { currentPassword, newPassword } = c.req.valid("json")
        const profile = await getProfile(await serviceContext(c, hooks))
        const personal = [profile.username, profile.email, profile.firstName, profile.lastName]
        const problem = passwordProblem(newPassword, personal)
        if (problem) {
          return fail(c, 422, {
            code: "VALIDATION_ERROR",
            message: problem,
            fields: { newPassword: problem },
          })
        }
        try {
          const api = await authApi(c)
          await api.changePassword({
            body: { currentPassword, newPassword },
            headers: c.req.raw.headers,
          })
        } catch (error) {
          if (!(error instanceof APIError) || error.body?.code !== "INVALID_PASSWORD") throw error
          const message = msg("The current password is incorrect.")
          return fail(c, 422, {
            code: "INVALID_PASSWORD",
            message,
            fields: { currentPassword: message },
          })
        }
        return ok(c, { changed: true })
      },
    )
    .post("/me/sessions/revoke-others", requireUser(), sessionOnly, async (c) => {
      await (await authApi(c)).revokeOtherSessions({ headers: c.req.raw.headers })
      return ok(c, { revoked: true })
    })
}
