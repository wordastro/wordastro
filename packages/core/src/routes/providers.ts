import { zValidator } from "@hono/zod-validator"
import { Hono } from "hono"
import { z } from "zod"
import { requireCapability } from "../auth/guard.ts"
import type { AuthEnv } from "../auth/runtime.ts"
import type { HookEngine } from "../hooks/engine.ts"
import { ok } from "../responses.ts"
import { listProviders, selectProvider } from "../services/providers.ts"
import { invalidInput, serviceContext } from "./service-context.ts"

const selectBody = z.object({ providerId: z.string().trim().min(1).max(100) })
const contractParam = z.object({ contract: z.string().min(1).max(100) })

/** Provider registry routes (docs/10 provider.md §16); admin only. */
export function providerRoutes(hooks: HookEngine) {
  return new Hono<AuthEnv>()
    .get("/providers", requireCapability("settings:manage"), async (c) =>
      ok(c, await listProviders(await serviceContext(c, hooks))),
    )
    .post(
      "/providers/:contract/select",
      requireCapability("settings:manage"),
      zValidator("param", contractParam, invalidInput),
      zValidator("json", selectBody, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        const { contract } = c.req.valid("param")
        const { providerId } = c.req.valid("json")
        return ok(c, await selectProvider(ctx, contract, providerId))
      },
    )
}
