import { zValidator } from "@hono/zod-validator"
import type { Hono } from "hono"
import { z } from "zod"
import { requireUser } from "../auth/guard.ts"
import type { AuthEnv } from "../auth/runtime.ts"
import type { HookEngine } from "../hooks/engine.ts"
import { ok } from "../responses.ts"
import { createPreviewUrl, previewUrlSchema } from "../services/preview.ts"
import { invalidInput, serviceContext } from "./service-context.ts"

const params = z.object({ type: z.string().min(1).max(64), id: z.string().min(1).max(64) })

/** `POST /content/:type/:id/preview-url` (docs/05 §10). */
export function registerPreviewRoutes(app: Hono<AuthEnv>, hooks: HookEngine): void {
  app.post(
    "/content/:type/:id/preview-url",
    requireUser(),
    zValidator("param", params, invalidInput),
    zValidator("json", previewUrlSchema, invalidInput),
    async (c) => {
      const { type, id } = c.req.valid("param")
      const ctx = await serviceContext(c, hooks)
      return ok(c, await createPreviewUrl(ctx, type, id, c.req.valid("json")))
    },
  )
}
