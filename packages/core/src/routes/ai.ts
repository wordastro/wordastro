import { zValidator } from "@hono/zod-validator"
import { Hono } from "hono"
import { z } from "zod"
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
import {
  assertOwnConversation,
  getAgentConversation,
  listAgentConversations,
  saveAgentTurn,
} from "../services/ai-conversations.ts"
import { agentWorkspace } from "../services/ai-workspace.ts"
import { invalidInput, serviceContext } from "./service-context.ts"

const conversationParam = z.object({ id: z.string().min(1).max(64) })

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
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        const input = c.req.valid("json")
        if (input.conversationId) await assertOwnConversation(ctx, input.conversationId)
        const result = await agentChat(ctx, input)
        const userText =
          [...input.messages].reverse().find((message) => message.role === "user")?.content ?? ""
        const conversationId = await saveAgentTurn(ctx, {
          ...(input.conversationId ? { conversationId: input.conversationId } : {}),
          userText,
          reply: result,
        })
        return ok(c, { ...result, conversationId })
      },
    )
    .get("/ai/conversations", requireCapability("ai:build"), async (c) =>
      ok(c, await listAgentConversations(await serviceContext(c, hooks))),
    )
    .get(
      "/ai/conversations/:id",
      requireCapability("ai:build"),
      zValidator("param", conversationParam, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        return ok(c, await getAgentConversation(ctx, c.req.valid("param").id))
      },
    )
    .get("/ai/workspace", requireCapability("ai:build"), async (c) =>
      ok(c, await agentWorkspace(await serviceContext(c, hooks))),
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
