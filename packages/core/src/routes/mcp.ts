import { zValidator } from "@hono/zod-validator"
import { Hono } from "hono"
import { requireUser } from "../auth/guard.ts"
import type { AuthEnv } from "../auth/runtime.ts"
import type { HookEngine } from "../hooks/engine.ts"
import { handleMcp, mcpRequestSchema } from "../services/mcp.ts"
import { invalidInput, serviceContext } from "./service-context.ts"

/** MCP Streamable HTTP endpoint (docs/09 §4); OAuth is not built yet, use Bearer API tokens. */
export function mcpRoutes(hooks: HookEngine) {
  return new Hono<AuthEnv>().post(
    "/mcp",
    requireUser(),
    zValidator("json", mcpRequestSchema, invalidInput),
    async (c) => {
      const request = c.req.valid("json")
      if (request.id === undefined) return c.body(null, 202)
      const ctx = await serviceContext(c, hooks)
      return c.json(await handleMcp(ctx, request), 200)
    },
  )
}
