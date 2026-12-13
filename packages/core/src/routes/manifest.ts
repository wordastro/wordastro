import { Hono } from "hono"
import { requireUser } from "../auth/guard.ts"
import { resolveAuth } from "../auth/resolve.ts"
import type { AuthEnv } from "../auth/runtime.ts"
import type { HookEngine } from "../hooks/engine.ts"
import { ok } from "../responses.ts"
import { getManifest } from "../services/manifest.ts"
import { serviceContext } from "./service-context.ts"

/** `GET /wa-api/manifest`: the admin shell menu filtered by the caller's capabilities. */
export function manifestRoutes(hooks: HookEngine) {
  return new Hono<AuthEnv>().get("/manifest", requireUser(), async (c) => {
    const state = await resolveAuth(c)
    if (!state) throw new Error("authGuard let an anonymous request through")
    return ok(c, await getManifest(await serviceContext(c, hooks), state.user))
  })
}
