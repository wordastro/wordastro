import type { Hono } from "hono"
import { requireUser } from "../auth/guard.ts"
import { resolveAuth } from "../auth/resolve.ts"
import type { AuthEnv } from "../auth/runtime.ts"
import { ok } from "../responses.ts"

/** `GET /wa-api/me`: the caller, role and effective capabilities. */
export function registerMeRoutes(app: Hono<AuthEnv>): void {
  app.get("/me", requireUser(), async (c) => {
    const state = await resolveAuth(c)
    if (!state) throw new Error("authGuard let an anonymous request through")
    return ok(c, {
      user: state.user,
      role: state.user.role,
      capabilities: [...state.capabilities].sort(),
      via: state.via,
    })
  })
}
