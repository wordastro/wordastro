import { zValidator } from "@hono/zod-validator"
import { Hono } from "hono"
import { z } from "zod"
import { requireUser } from "../auth/guard.ts"
import type { AuthEnv } from "../auth/runtime.ts"
import type { HookEngine } from "../hooks/engine.ts"
import { ok } from "../responses.ts"
import {
  collectionCreateSchema,
  collectionUpdateSchema,
  createCollection,
  deleteCollection,
  getCollection,
  listCollections,
  updateCollection,
} from "../services/collections.ts"
import { invalidInput, serviceContext } from "./service-context.ts"

const slugParam = z.object({ slug: z.string().min(1).max(64) })

/** Admin RPC `collections` (docs/13 §3); schema changes need `schema:manage` in the service. */
export function collectionRoutes(hooks: HookEngine) {
  return new Hono<AuthEnv>()
    .get("/collections", requireUser(), async (c) =>
      ok(c, await listCollections(await serviceContext(c, hooks))),
    )
    .get(
      "/collections/:slug",
      requireUser(),
      zValidator("param", slugParam, invalidInput),
      async (c) =>
        ok(c, await getCollection(await serviceContext(c, hooks), c.req.valid("param").slug)),
    )
    .post(
      "/collections",
      requireUser(),
      zValidator("json", collectionCreateSchema, invalidInput),
      async (c) =>
        ok(c, await createCollection(await serviceContext(c, hooks), c.req.valid("json")), 201),
    )
    .patch(
      "/collections/:slug",
      requireUser(),
      zValidator("param", slugParam, invalidInput),
      zValidator("json", collectionUpdateSchema, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        return ok(c, await updateCollection(ctx, c.req.valid("param").slug, c.req.valid("json")))
      },
    )
    .delete(
      "/collections/:slug",
      requireUser(),
      zValidator("param", slugParam, invalidInput),
      async (c) => {
        const { slug } = c.req.valid("param")
        await deleteCollection(await serviceContext(c, hooks), slug)
        return ok(c, { slug, deleted: true })
      },
    )
}
