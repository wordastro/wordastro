import { zValidator } from "@hono/zod-validator"
import { Hono } from "hono"
import { z } from "zod"
import { requireCapability } from "../auth/guard.ts"
import type { AuthEnv } from "../auth/runtime.ts"
import {
  listChangesets,
  mergeChangeset,
  proposeChangeset,
  rejectChangeset,
  revertChangeset,
} from "../changesets/service.ts"
import type { HookEngine } from "../hooks/engine.ts"
import { ok } from "../responses.ts"
import { invalidInput, serviceContext } from "./service-context.ts"

const idParam = z.object({ id: z.string().min(1).max(64) })
const listQuery = z.object({
  status: z.enum(["pending", "merged", "rejected", "reverted"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
})
const proposeBody = z.object({
  kind: z.string().min(1).max(100),
  target: z.string().min(1).max(200).optional(),
  payload: z.unknown(),
})

/** Changeset Inbox routes (docs/10 provider.md §11, §16); admin only. */
export function changesetRoutes(hooks: HookEngine) {
  const admin = requireCapability("settings:manage")
  return new Hono<AuthEnv>()
    .get("/changesets", admin, zValidator("query", listQuery, invalidInput), async (c) =>
      ok(c, await listChangesets(await serviceContext(c, hooks), c.req.valid("query"))),
    )
    .post("/changesets", admin, zValidator("json", proposeBody, invalidInput), async (c) => {
      const ctx = await serviceContext(c, hooks)
      const { kind, target, payload } = c.req.valid("json")
      const result = await proposeChangeset(ctx, { kind, target, payload, source: "user" })
      return ok(c, result, 201)
    })
    .post("/changesets/:id/merge", admin, zValidator("param", idParam, invalidInput), async (c) => {
      const ctx = await serviceContext(c, hooks)
      return ok(c, await mergeChangeset(ctx, c.req.valid("param").id))
    })
    .post(
      "/changesets/:id/reject",
      admin,
      zValidator("param", idParam, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        return ok(c, await rejectChangeset(ctx, c.req.valid("param").id))
      },
    )
    .post(
      "/changesets/:id/revert",
      admin,
      zValidator("param", idParam, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        return ok(c, await revertChangeset(ctx, c.req.valid("param").id))
      },
    )
}
