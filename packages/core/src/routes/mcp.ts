import { zValidator } from "@hono/zod-validator"
import { Hono } from "hono"
import { requireCapability, requireUser } from "../auth/guard.ts"
import type { AuthEnv } from "../auth/runtime.ts"
import type { HookEngine } from "../hooks/engine.ts"
import { handleMcp, mcpRequestSchema } from "../services/mcp.ts"
import { MCP_SKILL_FILENAME, mcpSkillZip } from "../services/mcp-skill.ts"
import { invalidInput, serviceContext } from "./service-context.ts"

/** Read-only tools share the 60/min bucket; every write tool has its own 20/min bucket. */
const READ_TOOLS = new Set([
  "site.getInfo",
  "site.plan",
  "schema.listCollections",
  "schema.getCollection",
  "content.list",
  "content.get",
  "search.query",
  "patterns.list",
  "taxonomies.list",
  "taxonomies.listTerms",
  "menus.get",
  "providers.list",
  "providers.describe",
  "changesets.list",
])

/** MCP Streamable HTTP endpoint (docs/09 §4): OAuth 2.1 tokens or Bearer API tokens. */
export function mcpRoutes(hooks: HookEngine) {
  return new Hono<AuthEnv>()
    .use("/mcp", async (c, next) => {
      await next()
      if (c.res.status === 401) {
        const siteUrl = c.get("waAuth").siteUrl
        const origin = siteUrl ? new URL(siteUrl).origin : new URL(c.req.url).origin
        c.header(
          "WWW-Authenticate",
          `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource"`,
        )
      }
    })
    .get("/mcp/skill", requireCapability("ai:use"), async (c) => {
      const bytes = mcpSkillZip(await serviceContext(c, hooks), new URL(c.req.url).origin)
      return new Response(bytes as unknown as BodyInit, {
        status: 200,
        headers: {
          "content-type": "application/zip",
          "content-disposition": `attachment; filename="${MCP_SKILL_FILENAME}"`,
          "content-length": String(bytes.byteLength),
          "cache-control": "no-store",
        },
      })
    })
    .post("/mcp", requireUser(), zValidator("json", mcpRequestSchema, invalidInput), async (c) => {
      const request = c.req.valid("json")
      if (request.id === undefined) return c.body(null, 202)
      const ctx = {
        ...(await serviceContext(c, hooks)),
        origin: { source: "mcp" as const },
        ai: true,
      }
      if (request.method === "tools/call" && ctx.user) {
        const state = c.get("waAuthState")
        const params =
          request.params && typeof request.params === "object"
            ? (request.params as Record<string, unknown>)
            : {}
        const write = !READ_TOOLS.has(typeof params.name === "string" ? params.name : "")
        const bucket = write ? "write" : "call"
        const limit = write ? 20 : 60
        const owner = state?.tokenId ?? `user-${ctx.user.id}`
        const outcome = await c
          .get("waAuth")
          .platform.rateLimiter.limit(`mcp:${owner}:${bucket}`, { limit, windowMs: 60_000 })
        const resetSeconds = Math.max(0, Math.ceil((outcome.resetAt.getTime() - Date.now()) / 1000))
        c.header("RateLimit-Limit", String(limit))
        c.header("RateLimit-Remaining", String(outcome.remaining))
        c.header("RateLimit-Reset", String(resetSeconds))
        if (!outcome.success) {
          c.header("Retry-After", String(resetSeconds))
          return c.json(
            {
              jsonrpc: "2.0",
              id: request.id ?? null,
              error: { code: -32029, message: "Rate limit exceeded" },
            },
            429,
          )
        }
      }
      return c.json(await handleMcp(ctx, request), 200)
    })
}
