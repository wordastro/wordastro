import { zValidator } from "@hono/zod-validator"
import { Hono } from "hono"
import { z } from "zod"
import { requireCapability } from "../auth/guard.ts"
import type { AuthEnv } from "../auth/runtime.ts"
import type { HookEngine } from "../hooks/engine.ts"
import { ok } from "../responses.ts"
import {
  COMPONENT_CAPABILITY,
  componentPushSchema,
  getComponent,
  listComponents,
  pushComponent,
} from "../services/components.ts"
import { invalidInput, serviceContext } from "./service-context.ts"

const nameParam = z.object({
  namespace: z.enum(["theme", "site"]),
  name: z.string().regex(/^[A-Za-z][\w-]{0,62}$/),
})

/** Appearance → template component upload RPC (docs/21 §10.2). */
export function componentRoutes(hooks: HookEngine) {
  const guard = requireCapability(COMPONENT_CAPABILITY)
  return new Hono<AuthEnv>()
    .get("/components", guard, async (c) => {
      return ok(c, await listComponents(await serviceContext(c, hooks)))
    })
    .post(
      "/components",
      guard,
      zValidator("json", componentPushSchema, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        return ok(c, await pushComponent(ctx, c.req.valid("json")), 201)
      },
    )
    .get(
      "/components/:namespace/:name",
      guard,
      zValidator("param", nameParam, invalidInput),
      async (c) => {
        const { namespace, name } = c.req.valid("param")
        return ok(c, await getComponent(await serviceContext(c, hooks), `${namespace}/${name}`))
      },
    )
}
