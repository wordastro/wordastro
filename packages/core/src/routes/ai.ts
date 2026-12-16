import { zValidator } from "@hono/zod-validator"
import { Hono } from "hono"
import { requireCapability } from "../auth/guard.ts"
import type { AuthEnv } from "../auth/runtime.ts"
import type { HookEngine } from "../hooks/engine.ts"
import { ok } from "../responses.ts"
import { aiChatSchema, chatWithAi } from "../services/ai.ts"
import { agentChat, agentChatSchema } from "../services/ai-agent.ts"
import {
  builderBriefSchema,
  builderBuildSchema,
  buildSite,
  planSite,
} from "../services/ai-builder.ts"
import { invalidInput, serviceContext } from "./service-context.ts"

/** Appearance → AI chat RPC (docs/09): OpenAI-compatible provider, guarded by `ai:use`. */
export function aiRoutes(hooks: HookEngine) {
  return new Hono<AuthEnv>()
    .post(
      "/ai/chat",
      requireCapability("ai:use"),
      zValidator("json", aiChatSchema, invalidInput),
      async (c) => ok(c, await chatWithAi(await serviceContext(c, hooks), c.req.valid("json"))),
    )
    .post(
      "/ai/agent",
      requireCapability("ai:build"),
      zValidator("json", agentChatSchema, invalidInput),
      async (c) => ok(c, await agentChat(await serviceContext(c, hooks), c.req.valid("json"))),
    )
    .post(
      "/ai/builder/plan",
      requireCapability("ai:build"),
      zValidator("json", builderBriefSchema, invalidInput),
      async (c) => ok(c, await planSite(await serviceContext(c, hooks), c.req.valid("json"))),
    )
    .post(
      "/ai/builder/build",
      requireCapability("ai:build"),
      zValidator("json", builderBuildSchema, invalidInput),
      async (c) => ok(c, await buildSite(await serviceContext(c, hooks), c.req.valid("json"))),
    )
}
