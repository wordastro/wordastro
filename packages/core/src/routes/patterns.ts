import { zValidator } from "@hono/zod-validator"
import { Hono } from "hono"
import { z } from "zod"
import { requireUser } from "../auth/guard.ts"
import type { AuthEnv } from "../auth/runtime.ts"
import type { HookEngine } from "../hooks/engine.ts"
import { ok } from "../responses.ts"
import {
  createPattern,
  deletePattern,
  duplicatePattern,
  getPattern,
  listPatterns,
  patternCreateSchema,
  patternUpdateSchema,
  updatePattern,
} from "../services/patterns.ts"
import { invalidInput, serviceContext } from "./service-context.ts"

const idParam = z.object({ id: z.string().min(1).max(64) })

/** Synced/reusable section patterns (docs/21 §5); capabilities are checked in the services. */
export function patternRoutes(hooks: HookEngine) {
  return new Hono<AuthEnv>()
    .get("/patterns", requireUser(), async (c) =>
      ok(c, await listPatterns(await serviceContext(c, hooks))),
    )
    .get("/patterns/:id", requireUser(), zValidator("param", idParam, invalidInput), async (c) =>
      ok(c, await getPattern(await serviceContext(c, hooks), c.req.valid("param").id)),
    )
    .post(
      "/patterns",
      requireUser(),
      zValidator("json", patternCreateSchema, invalidInput),
      async (c) =>
        ok(c, await createPattern(await serviceContext(c, hooks), c.req.valid("json")), 201),
    )
    .patch(
      "/patterns/:id",
      requireUser(),
      zValidator("param", idParam, invalidInput),
      zValidator("json", patternUpdateSchema, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        return ok(c, await updatePattern(ctx, c.req.valid("param").id, c.req.valid("json")))
      },
    )
    .post(
      "/patterns/:id/duplicate",
      requireUser(),
      zValidator("param", idParam, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        return ok(c, await duplicatePattern(ctx, c.req.valid("param").id), 201)
      },
    )
    .delete(
      "/patterns/:id",
      requireUser(),
      zValidator("param", idParam, invalidInput),
      async (c) => {
        const { id } = c.req.valid("param")
        return ok(c, await deletePattern(await serviceContext(c, hooks), id))
      },
    )
}
