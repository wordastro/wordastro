import { zValidator } from "@hono/zod-validator"
import { Hono } from "hono"
import { z } from "zod"
import { requireCapability } from "../auth/guard.ts"
import type { AuthEnv } from "../auth/runtime.ts"
import {
  activateDefinition,
  createDefinition,
  listDefinitions,
  runPublicDefinitionAction,
} from "../definitions/service.ts"
import type { HookEngine } from "../hooks/engine.ts"
import { msg } from "../msg.ts"
import { fail, ok } from "../responses.ts"
import { invalidInput, serviceContext } from "./service-context.ts"

const versionParam = z.object({
  pluginId: z.string().min(1).max(64),
  version: z.coerce.number().int().min(1),
})
const actionParam = z.object({
  pluginId: z.string().min(1).max(64),
  action: z.string().min(1).max(64),
})
const actionBody = z.record(z.string(), z.unknown())

const ACTION_RATE_LIMIT = { limit: 20, windowMs: 60_000 }

/** Tanım definition routes (docs/10 provider.md §3.1, §11, §16); public action route included. */
export function definitionRoutes(hooks: HookEngine) {
  const admin = requireCapability("settings:manage")
  return new Hono<AuthEnv>()
    .get("/definitions", admin, async (c) =>
      ok(c, await listDefinitions(await serviceContext(c, hooks))),
    )
    .post(
      "/definitions",
      admin,
      zValidator("json", z.record(z.string(), z.unknown()), invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        return ok(c, await createDefinition(ctx, c.req.valid("json")), 201)
      },
    )
    .post(
      "/definitions/:pluginId/versions/:version/activate",
      admin,
      zValidator("param", versionParam, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        const { pluginId, version } = c.req.valid("param")
        return ok(c, await activateDefinition(ctx, pluginId, version))
      },
    )
    .post(
      "/definitions/:pluginId/actions/:action",
      zValidator("param", actionParam, invalidInput),
      zValidator("json", actionBody, invalidInput),
      async (c) => {
        const platform = c.get("waAuth").platform
        const { pluginId, action } = c.req.valid("param")
        const ip = platform.clientIp.from(c.req.raw.headers)
        const limited = await platform.rateLimiter.limit(
          `definition:${pluginId}:${ip ?? "unknown"}`,
          ACTION_RATE_LIMIT,
        )
        if (!limited.success) {
          return fail(c, 429, { code: "RATE_LIMITED", message: msg("Too many requests") })
        }
        const ctx = await serviceContext(c, hooks)
        const result = await runPublicDefinitionAction(ctx, pluginId, action, c.req.valid("json"))
        return ok(c, result)
      },
    )
}
