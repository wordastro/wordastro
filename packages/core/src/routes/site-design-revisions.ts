import { zValidator } from "@hono/zod-validator"
import { Hono } from "hono"
import { z } from "zod"
import { requireUser } from "../auth/guard.ts"
import type { AuthEnv } from "../auth/runtime.ts"
import type { HookEngine } from "../hooks/engine.ts"
import { ok } from "../responses.ts"
import { listDesignRevisions, restoreDesignRevision } from "../services/site-design-revisions.ts"
import { invalidInput, serviceContext } from "./service-context.ts"

const idParam = z.object({ id: z.string().min(1).max(64) })

/** Home design revision history RPC (docs/20 §7); capability is checked in the services. */
export function siteDesignRevisionRoutes(hooks: HookEngine) {
  return new Hono<AuthEnv>()
    .get("/site-design/revisions", requireUser(), async (c) => {
      const ctx = await serviceContext(c, hooks)
      return ok(c, await listDesignRevisions(ctx))
    })
    .post(
      "/site-design/revisions/:id/restore",
      requireUser(),
      zValidator("param", idParam, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        return ok(c, await restoreDesignRevision(ctx, c.req.valid("param").id))
      },
    )
}
