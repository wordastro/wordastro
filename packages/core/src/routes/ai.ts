import { zValidator } from "@hono/zod-validator"
import { Hono } from "hono"
import { requireCapability } from "../auth/guard.ts"
import type { AuthEnv } from "../auth/runtime.ts"
import type { HookEngine } from "../hooks/engine.ts"
import { ok } from "../responses.ts"
import { aiChatSchema, chatWithAi } from "../services/ai.ts"
import { invalidInput, serviceContext } from "./service-context.ts"

/** Appearance → AI chat RPC (docs/09): OpenAI-compatible provider, guarded by `ai:use`. */
export function aiRoutes(hooks: HookEngine) {
  return new Hono<AuthEnv>().post(
    "/ai/chat",
    requireCapability("ai:use"),
    zValidator("json", aiChatSchema, invalidInput),
    async (c) => ok(c, await chatWithAi(await serviceContext(c, hooks), c.req.valid("json"))),
  )
}
