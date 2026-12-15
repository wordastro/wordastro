// MCP Streamable HTTP endpoint (docs/09 §4): JSON-RPC initialize/list/call over the shared AI
// tool registry, authenticated by an admin session or Bearer API token; every tool call is logged
// in `mcp_activity`. OAuth 2.1 dynamic registration is still open.
import { createCoreRegistry } from "@wa/blocks"
import { mcpActivity, nowIso, ulid } from "@wa/db"
import { desc } from "drizzle-orm"
import { z } from "zod"
import { can } from "../auth/capabilities.ts"
import { availableTools, callTool, toolSchema } from "./ai-tools.ts"
import { requireCan, type ServiceContext, ServiceError } from "./context.ts"

export const MCP_PROTOCOL_VERSION = "2025-03-26"

export const mcpRequestSchema = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.string(), z.number(), z.null()]).optional(),
  method: z.string().min(1).max(200),
  params: z.unknown().optional(),
})

export type McpRequest = z.infer<typeof mcpRequestSchema>

interface JsonRpcError {
  code: number
  message: string
}

function reply(id: McpRequest["id"], result: unknown) {
  return { jsonrpc: "2.0" as const, id: id ?? null, result }
}

function failure(id: McpRequest["id"], error: JsonRpcError) {
  return { jsonrpc: "2.0" as const, id: id ?? null, error }
}

async function logActivity(
  ctx: ServiceContext,
  entry: { method: string; tool: string | null; status: string; meta?: Record<string, unknown> },
): Promise<void> {
  const now = nowIso()
  await ctx.platform.db.client
    .insert(mcpActivity)
    .values({
      id: ulid(),
      userId: ctx.user?.id ?? null,
      clientId: null,
      method: entry.method,
      tool: entry.tool,
      status: entry.status,
      meta: entry.meta ?? {},
      at: now,
      createdAt: now,
      updatedAt: now,
    })
    .catch(() => {})
}

export async function handleMcp(
  ctx: ServiceContext,
  request: McpRequest,
): Promise<{ jsonrpc: "2.0"; id: string | number | null; result?: unknown; error?: JsonRpcError }> {
  const { id, method, params } = request
  if (method === "initialize") {
    const record = params && typeof params === "object" ? (params as Record<string, unknown>) : {}
    const asked = typeof record.protocolVersion === "string" ? record.protocolVersion : undefined
    return reply(id, {
      protocolVersion: asked || MCP_PROTOCOL_VERSION,
      capabilities: { tools: { listChanged: false }, resources: {}, prompts: {} },
      serverInfo: { name: "wordastro", version: "0.1.0" },
    })
  }
  if (method === "notifications/initialized") return reply(id, {})
  if (method === "ping") return reply(id, {})
  if (method === "tools/list") {
    return reply(id, { tools: availableTools(ctx).map(toolSchema) })
  }
  if (method === "resources/list") {
    return reply(id, {
      resources: [
        { uri: "wa://schema", name: "Site schema", mimeType: "application/json" },
        { uri: "wa://site", name: "Site settings", mimeType: "application/json" },
        { uri: "wa://blocks", name: "Core block catalog", mimeType: "application/json" },
      ],
    })
  }
  if (method === "prompts/list") {
    return reply(id, {
      prompts: [
        {
          name: "build-site",
          description: "Build a site from a brief",
          arguments: [{ name: "brief", required: true }],
        },
        {
          name: "write-post",
          description: "Write a post in a collection",
          arguments: [{ name: "title", required: true }],
        },
        {
          name: "seo-audit",
          description: "Audit a page or entry for search and accessibility",
          arguments: [
            { name: "url", required: false },
            { name: "title", required: false },
          ],
        },
        {
          name: "translate-page",
          description: "Translate an entry to another locale",
          arguments: [
            { name: "id", required: true },
            { name: "locale", required: true },
          ],
        },
      ],
    })
  }
  if (method === "tools/call") {
    const record = params && typeof params === "object" ? (params as Record<string, unknown>) : {}
    const name = typeof record.name === "string" ? record.name : ""
    const args = record.arguments
    if (!name) return failure(id, { code: -32602, message: "Missing tool name" })
    const started = Date.now()
    try {
      const output = await callTool(ctx, name, args)
      await logActivity(ctx, {
        method: "tools/call",
        tool: name,
        status: "ok",
        meta: { durationMs: Date.now() - started },
      })
      return reply(id, {
        content: [{ type: "text", text: JSON.stringify(output) }],
      })
    } catch (error) {
      const message =
        error instanceof ServiceError
          ? error.message
          : error instanceof Error
            ? error.message
            : String(error)
      const code = error instanceof ServiceError ? error.code : "TOOL_ERROR"
      await logActivity(ctx, {
        method: "tools/call",
        tool: name,
        status: "error",
        meta: { durationMs: Date.now() - started, code },
      })
      return reply(id, {
        content: [{ type: "text", text: JSON.stringify({ error: { code, message } }) }],
        isError: true,
      })
    }
  }
  if (method === "resources/read") {
    const record = params && typeof params === "object" ? (params as Record<string, unknown>) : {}
    const uri = typeof record.uri === "string" ? record.uri : ""
    if (
      uri === "wa://site" &&
      ctx.user &&
      can({ id: ctx.user.id, capabilities: ctx.user.capabilities }, "settings:manage")
    ) {
      const { getOptions } = await import("./options.ts")
      const data = await getOptions(ctx, ["site:blogname", "site:blogdescription", "site:locale"])
      return reply(id, {
        contents: [{ uri, mimeType: "application/json", text: JSON.stringify(data) }],
      })
    }
    if (uri === "wa://blocks" && ctx.user) {
      const data = createCoreRegistry()
        .list()
        .map((block) => ({
          name: block.name,
          title: block.title,
          description: block.description ?? null,
          category: block.category,
          version: block.version,
          allowedBlocks: block.allowedBlocks ?? null,
        }))
      return reply(id, {
        contents: [{ uri, mimeType: "application/json", text: JSON.stringify({ blocks: data }) }],
      })
    }
    if (
      uri === "wa://schema" &&
      ctx.user &&
      can({ id: ctx.user.id, capabilities: ctx.user.capabilities }, "content:read")
    ) {
      const { listCollections } = await import("./collections.ts")
      const data = await listCollections(ctx)
      return reply(id, {
        contents: [{ uri, mimeType: "application/json", text: JSON.stringify(data) }],
      })
    }
    return failure(id, { code: -32602, message: `Unknown resource: ${uri}` })
  }
  if (method === "prompts/get") {
    const record = params && typeof params === "object" ? (params as Record<string, unknown>) : {}
    const name = typeof record.name === "string" ? record.name : ""
    const args =
      record.arguments && typeof record.arguments === "object"
        ? (record.arguments as Record<string, unknown>)
        : {}
    if (name === "build-site") {
      return reply(id, {
        description: "Build a site from a brief",
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text: `Plan and build a website from this brief: ${String(args.brief ?? "")}`,
            },
          },
        ],
      })
    }
    if (name === "write-post") {
      return reply(id, {
        description: "Write a post in a collection",
        messages: [
          {
            role: "user",
            content: { type: "text", text: `Write a post titled: ${String(args.title ?? "")}` },
          },
        ],
      })
    }
    if (name === "seo-audit") {
      const target = [args.url, args.title].filter(Boolean).join(" — ") || "the home page"
      return reply(id, {
        description: "Audit a page or entry for search and accessibility",
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text: `Audit ${target} for search basics (title, description, headings, internal links) and report concrete fixes.`,
            },
          },
        ],
      })
    }
    if (name === "translate-page") {
      return reply(id, {
        description: "Translate an entry to another locale",
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text: `Translate entry ${String(args.id ?? "")} into ${String(args.locale ?? "")} while keeping its formatting.`,
            },
          },
        ],
      })
    }
    return failure(id, { code: -32602, message: `Unknown prompt: ${name}` })
  }
  return failure(id, { code: -32601, message: `Method not found: ${method}` })
}

/** Recent MCP/tool activity for the AI Access screen (docs/06 §10.6). */
export async function listMcpActivity(ctx: ServiceContext, limit = 20) {
  requireCan(ctx, "ai:use")
  return ctx.platform.db.client
    .select()
    .from(mcpActivity)
    .orderBy(desc(mcpActivity.at), desc(mcpActivity.id))
    .limit(Math.min(Math.max(limit, 1), 100))
}
