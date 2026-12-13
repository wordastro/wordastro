import { zValidator } from "@hono/zod-validator"
import { Hono } from "hono"
import { z } from "zod"
import { requireCapability } from "../auth/guard.ts"
import type { AuthEnv } from "../auth/runtime.ts"
import type { HookEngine } from "../hooks/engine.ts"
import { ok } from "../responses.ts"
import { getOptions, listSiteOptions, optionsPatchSchema, setOptions } from "../services/options.ts"
import { invalidInput, serviceContext } from "./service-context.ts"

/** `?keys=site:a,site:b`; without it every `site:*` setting is returned. */
const keysQuery = z.object({ keys: z.string().max(10_000).optional() })

/** Admin RPC `options` (docs/13 §3): only `site:*` keys, `settings:manage` for read and write. */
export function optionsRoutes(hooks: HookEngine) {
  return new Hono<AuthEnv>()
    .get(
      "/options",
      requireCapability("settings:manage"),
      zValidator("query", keysQuery, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        const { keys } = c.req.valid("query")
        if (keys === undefined) return ok(c, await listSiteOptions(ctx))
        const wanted = keys
          .split(",")
          .map((key) => key.trim())
          .filter(Boolean)
        return ok(c, await getOptions(ctx, wanted))
      },
    )
    .patch(
      "/options",
      requireCapability("settings:manage"),
      zValidator("json", optionsPatchSchema, invalidInput),
      async (c) => ok(c, await setOptions(await serviceContext(c, hooks), c.req.valid("json"))),
    )
}
