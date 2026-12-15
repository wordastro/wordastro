// Shared AI/MCP tool registry (docs/09 §5): every tool has a Zod input schema, a capability check
// and a service-level handler, so the builder, MCP server and future assistant use the same set.
import { z } from "zod"
import { can } from "../auth/capabilities.ts"
import { builderBriefSchema, builderBuildSchema, buildSite, planSite } from "./ai-builder.ts"
import { listCollections } from "./collections.ts"
import { parseInput, requireCan, type ServiceContext, ServiceError } from "./context.ts"
import { createEntry, getEntry, listEntries, updateEntry } from "./entries.ts"
import { entryCreateSchema, entryListSchema, entryUpdateSchema } from "./entry-input.ts"
import { publishEntry, unpublishEntry } from "./entry-status.ts"
import { getOptions } from "./options.ts"
import { listPatterns } from "./patterns.ts"
import { searchEntries, searchInputSchema } from "./search.ts"

export interface AiTool {
  name: string
  description: string
  capability: string
  input: z.ZodType
  run: (ctx: ServiceContext, input: never) => Promise<unknown>
}

const idInput = z.object({ id: z.string().min(1).max(64) })

export const AI_TOOLS: AiTool[] = [
  {
    name: "site.getInfo",
    description: "Read the public site title, description, locale and front page settings.",
    capability: "settings:manage",
    input: z.object({}),
    run: async (ctx) =>
      getOptions(ctx, [
        "site:blogname",
        "site:blogdescription",
        "site:locale",
        "site:show_on_front",
        "site:posts_per_page",
      ]),
  },
  {
    name: "site.plan",
    description: "Plan a new website from a brief (title, tagline, palette, sections, pages).",
    capability: "ai:build",
    input: builderBriefSchema,
    run: async (ctx, input) => planSite(ctx, input as z.input<typeof builderBriefSchema>),
  },
  {
    name: "site.build",
    description: "Build and save the home design, settings and draft pages from a brief or plan.",
    capability: "ai:build",
    input: builderBuildSchema,
    run: async (ctx, input) => buildSite(ctx, input as z.input<typeof builderBuildSchema>),
  },
  {
    name: "schema.listCollections",
    description: "List collections (content types) on the site.",
    capability: "content:read",
    input: z.object({}),
    run: async (ctx) => listCollections(ctx),
  },
  {
    name: "content.list",
    description: "List entries in a collection, optionally filtered by status.",
    capability: "content:read",
    input: entryListSchema,
    run: async (ctx, input) => listEntries(ctx, input as z.input<typeof entryListSchema>),
  },
  {
    name: "content.get",
    description: "Get one entry including its custom field data and body.",
    capability: "content:read",
    input: idInput,
    run: async (ctx, input) => getEntry(ctx, (input as { id: string }).id),
  },
  {
    name: "content.create",
    description: "Create a draft or published entry in a collection.",
    capability: "content:create",
    input: entryCreateSchema,
    run: async (ctx, input) => createEntry(ctx, input as z.input<typeof entryCreateSchema>),
  },
  {
    name: "content.update",
    description: "Update an entry's title, content, status or custom field data.",
    capability: "content:edit_own",
    input: z.object({ id: z.string().min(1).max(64), patch: entryUpdateSchema }),
    run: async (ctx, input) => {
      const value = input as { id: string; patch: z.input<typeof entryUpdateSchema> }
      return updateEntry(ctx, value.id, value.patch)
    },
  },
  {
    name: "content.publish",
    description: "Publish an entry.",
    capability: "content:publish_own",
    input: idInput,
    run: async (ctx, input) => publishEntry(ctx, (input as { id: string }).id),
  },
  {
    name: "content.unpublish",
    description: "Unpublish a live entry back to draft.",
    capability: "content:publish_own",
    input: idInput,
    run: async (ctx, input) => unpublishEntry(ctx, (input as { id: string }).id),
  },
  {
    name: "search.query",
    description: "Search published content with the site's FTS index.",
    capability: "content:read",
    input: searchInputSchema,
    run: async (ctx, input) => searchEntries(ctx, input as z.input<typeof searchInputSchema>),
  },
  {
    name: "patterns.list",
    description: "List stored section patterns (synced and unsynced).",
    capability: "content:read",
    input: z.object({}),
    run: async (ctx) => listPatterns(ctx),
  },
]

export function availableTools(ctx: ServiceContext): AiTool[] {
  if (!ctx.user) return []
  const subject = { id: ctx.user.id, capabilities: ctx.user.capabilities }
  return AI_TOOLS.filter((tool) => can(subject, tool.capability))
}

export function toolSchema(tool: AiTool): {
  name: string
  description: string
  inputSchema: unknown
} {
  const schema = z.toJSONSchema(tool.input) as Record<string, unknown>
  delete schema.$schema
  return { name: tool.name, description: tool.description, inputSchema: schema }
}

export async function callTool(ctx: ServiceContext, name: string, args: unknown): Promise<unknown> {
  const tool = AI_TOOLS.find((candidate) => candidate.name === name)
  if (!tool) throw new ServiceError(404, "TOOL_NOT_FOUND", `Unknown tool: ${name}`)
  requireCan(ctx, tool.capability)
  const parsed = parseInput(tool.input, args ?? {})
  return await tool.run(ctx, parsed as never)
}
