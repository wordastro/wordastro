import { zValidator } from "@hono/zod-validator"
import { Hono } from "hono"
import { z } from "zod"
import { requireCapability } from "../auth/guard.ts"
import type { AuthEnv } from "../auth/runtime.ts"
import type { HookEngine } from "../hooks/engine.ts"
import { ok } from "../responses.ts"
import { deleteJob, jobListSchema, listJobs, retryJob, runJob } from "../services/jobs.ts"
import { siteHealth } from "../services/site-health.ts"
import { invalidInput, serviceContext } from "./service-context.ts"

const idParam = z.object({ id: z.string().min(1).max(64) })

/** Tools RPC (docs/06 §10.4–10.5): Site Health and Scheduled Actions, both `settings:manage`. */
export function toolRoutes(hooks: HookEngine, profile: () => string) {
  return new Hono<AuthEnv>()
    .get("/site-health", requireCapability("settings:manage"), async (c) => {
      const ctx = await serviceContext(c, hooks)
      return ok(c, await siteHealth(ctx, { profile: profile(), siteUrl: c.get("waAuth").siteUrl }))
    })
    .get(
      "/jobs",
      requireCapability("settings:manage"),
      zValidator("query", jobListSchema, invalidInput),
      async (c) => ok(c, await listJobs(await serviceContext(c, hooks), c.req.valid("query"))),
    )
    .post(
      "/jobs/:id/run",
      requireCapability("settings:manage"),
      zValidator("param", idParam, invalidInput),
      async (c) => ok(c, await runJob(await serviceContext(c, hooks), c.req.valid("param").id)),
    )
    .post(
      "/jobs/:id/retry",
      requireCapability("settings:manage"),
      zValidator("param", idParam, invalidInput),
      async (c) => ok(c, await retryJob(await serviceContext(c, hooks), c.req.valid("param").id)),
    )
    .delete(
      "/jobs/:id",
      requireCapability("settings:manage"),
      zValidator("param", idParam, invalidInput),
      async (c) => ok(c, await deleteJob(await serviceContext(c, hooks), c.req.valid("param").id)),
    )
}
