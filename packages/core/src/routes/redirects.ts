import { zValidator } from "@hono/zod-validator"
import { Hono } from "hono"
import { z } from "zod"
import { requireCapability } from "../auth/guard.ts"
import type { AuthEnv } from "../auth/runtime.ts"
import type { HookEngine } from "../hooks/engine.ts"
import { ok } from "../responses.ts"
import {
  createRedirect,
  deleteRedirect,
  importRedirects,
  listRedirects,
  REDIRECT_CAPABILITY,
  redirectInputSchema,
  redirectUpdateSchema,
  updateRedirect,
} from "../services/redirects.ts"
import { invalidInput, serviceContext } from "./service-context.ts"

const idParam = z.object({ id: z.string().min(1).max(64) })
const listQuery = z.object({ search: z.string().max(2048).optional() })
const importInput = z.object({
  format: z.enum(["csv", "json"]).default("csv"),
  data: z.string().min(1).max(2_000_000),
})
const guard = requireCapability(REDIRECT_CAPABILITY)

/** Redirect rules RPC (docs/11 seo §9): list, create, edit and delete. */
export function redirectRoutes(hooks: HookEngine) {
  return new Hono<AuthEnv>()
    .get("/redirects", guard, zValidator("query", listQuery, invalidInput), async (c) =>
      ok(c, await listRedirects(await serviceContext(c, hooks), c.req.valid("query"))),
    )
    .post("/redirects", guard, zValidator("json", redirectInputSchema, invalidInput), async (c) =>
      ok(c, await createRedirect(await serviceContext(c, hooks), c.req.valid("json")), 201),
    )
    .post("/redirects/import", guard, zValidator("json", importInput, invalidInput), async (c) =>
      ok(c, await importRedirects(await serviceContext(c, hooks), c.req.valid("json")), 201),
    )
    .patch(
      "/redirects/:id",
      guard,
      zValidator("param", idParam, invalidInput),
      zValidator("json", redirectUpdateSchema, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        return ok(c, await updateRedirect(ctx, c.req.valid("param").id, c.req.valid("json")))
      },
    )
    .delete("/redirects/:id", guard, zValidator("param", idParam, invalidInput), async (c) => {
      await deleteRedirect(await serviceContext(c, hooks), c.req.valid("param").id)
      return ok(c, { deleted: true })
    })
}
