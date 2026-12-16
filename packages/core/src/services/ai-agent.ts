// AI agent loop: offers the allowlisted registry tools over an OpenAI-compatible or
// Workers AI transport, runs tool calls with `ctx.ai` guards, and reports created changesets.
import { z } from "zod"
import { systemPrompt } from "./ai-agent-prompt.ts"
import { availableTools, callTool, toolSchema } from "./ai-tools.ts"
import {
  type AgentMessage,
  type AgentToolCall,
  type AgentToolSpec,
  type AgentTransport,
  completeAgentTurn,
} from "./ai-transport.ts"
import { pagePromptContext } from "./ai-workspace.ts"
import { parseInput, requireCan, type ServiceContext, ServiceError } from "./context.ts"
import { getEntry } from "./entries.ts"

export const MAX_AGENT_ROUNDS = 6
export const MAX_AGENT_TOOL_CALLS = 10
const MAX_TOOL_RESULT_CHARS = 8 * 1024

export const AGENT_TOOL_ALLOWLIST = [
  "providers.list",
  "providers.describe",
  "definitions.draft",
  "content.create",
  "content.get",
  "content.update",
  "changesets.list",
] as const

export const agentChatSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(8000),
      }),
    )
    .min(1)
    .max(40),
  locale: z.string().trim().min(2).max(35).optional(),
  conversationId: z.string().min(1).max(64).optional(),
  pageId: z.string().min(1).max(64).optional(),
})

export type AgentChatInput = z.infer<typeof agentChatSchema>

export interface AgentToolResult {
  name: string
  ok: boolean
  error?: string
}

export interface AgentChangesetRef {
  id: string
  kind: string
  target: string
  status: string
}

export interface AgentEntryRef {
  id: string
  title: string
  status: string
  collection: string
  slug?: string
}

export interface AgentChatResult {
  message: string
  model: string
  toolCalls: AgentToolResult[]
  changesets: AgentChangesetRef[]
  entries: AgentEntryRef[]
  conversationId?: string
}

const PUBLISHED_EDIT_ERROR =
  "Published pages are not edited by the AI; unpublish it or edit it in the editor."

function toolSpecs(tools: ReturnType<typeof availableTools>): AgentToolSpec[] {
  return tools.map((tool) => {
    const schema = toolSchema(tool)
    return { name: schema.name, description: schema.description, parameters: schema.inputSchema }
  })
}

function truncate(text: string): string {
  return text.length > MAX_TOOL_RESULT_CHARS ? text.slice(0, MAX_TOOL_RESULT_CHARS) : text
}

function collectEntry(target: Map<string, AgentEntryRef>, value: unknown): void {
  if (!value || typeof value !== "object") return
  const item = value as Record<string, unknown>
  if (
    typeof item.id === "string" &&
    typeof item.status === "string" &&
    typeof item.collection === "string"
  ) {
    target.set(item.id, {
      id: item.id,
      title: typeof item.title === "string" ? item.title : "",
      status: item.status,
      collection: item.collection,
      ...(typeof item.slug === "string" ? { slug: item.slug } : {}),
    })
  }
}

function collectChangesets(target: Map<string, AgentChangesetRef>, value: unknown): void {
  if (!value || typeof value !== "object") return
  const record = value as Record<string, unknown>
  const candidates = [record.changeset, record]
  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== "object") continue
    const item = candidate as Record<string, unknown>
    if (
      typeof item.id === "string" &&
      typeof item.kind === "string" &&
      typeof item.target === "string" &&
      typeof item.status === "string"
    ) {
      target.set(item.id, {
        id: item.id,
        kind: item.kind,
        target: item.target,
        status: item.status,
      })
    }
  }
}

function objectArgs(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? { ...(value as Record<string, unknown>) }
    : null
}

async function prepareToolArgs(ctx: ServiceContext, call: AgentToolCall): Promise<unknown> {
  if (call.name === "content.create") {
    const args = objectArgs(call.arguments)
    return args ? { ...args, status: "draft" } : call.arguments
  }
  if (call.name === "content.update") {
    const args = objectArgs(call.arguments)
    if (!args || typeof args.id !== "string") return call.arguments
    const entry = await getEntry(ctx, args.id)
    if (entry.status === "published") {
      throw new ServiceError(409, "ENTRY_PUBLISHED", PUBLISHED_EDIT_ERROR)
    }
    const patch = objectArgs(args.patch) ?? {}
    return { ...args, patch: { ...patch, status: "draft" } }
  }
  return call.arguments
}

async function runTool(
  ctx: ServiceContext,
  offered: Set<string>,
  call: AgentToolCall,
): Promise<{ ok: true; value: unknown } | { ok: false; error: string }> {
  if (!offered.has(call.name)) return { ok: false, error: `Tool not available: ${call.name}` }
  try {
    const args = await prepareToolArgs(ctx, call)
    return { ok: true, value: await callTool(ctx, call.name, args) }
  } catch (error) {
    if (error instanceof ServiceError) {
      const details = error.fields
        ? Object.entries(error.fields)
            .slice(0, 8)
            .map(([path, message]) => `${path}: ${message}`)
            .join("; ")
        : ""
      const text = details ? `${error.message} (${details})` : error.message
      return { ok: false, error: text.slice(0, 1000) }
    }
    console.error("AI tool call failed", error instanceof Error ? error.name : "error")
    return { ok: false, error: "Tool failed" }
  }
}

/** Runs the bounded tool-calling loop with an injectable transport (tests use a fake one). */
export async function agentChatWithTransport(
  ctx: ServiceContext,
  input: AgentChatInput,
  transport: AgentTransport,
): Promise<AgentChatResult> {
  requireCan(ctx, "ai:build")
  const data = parseInput(agentChatSchema, input)
  const allowed = new Set<string>(AGENT_TOOL_ALLOWLIST)
  const tools = availableTools(ctx).filter((tool) => allowed.has(tool.name))
  const offered = new Set(tools.map((tool) => tool.name))
  const specs = toolSpecs(tools)
  const history: AgentMessage[] = data.messages.map((message) => ({
    role: message.role,
    content: message.content,
  }))
  const toolCalls: AgentToolResult[] = []
  const changesets = new Map<string, AgentChangesetRef>()
  const entries = new Map<string, AgentEntryRef>()
  const pageContext = data.pageId ? pagePromptContext(await getEntry(ctx, data.pageId)) : undefined
  let model = ""
  const result = (message: string): AgentChatResult => ({
    message,
    model,
    toolCalls,
    changesets: [...changesets.values()],
    entries: [...entries.values()],
    ...(data.conversationId ? { conversationId: data.conversationId } : {}),
  })

  for (let round = 0; round < MAX_AGENT_ROUNDS; round++) {
    const turn = await transport(ctx, {
      system: systemPrompt(data.locale, pageContext),
      messages: history,
      tools: specs,
    })
    model = turn.model || model
    if (turn.toolCalls.length === 0) {
      return result(turn.message)
    }
    if (toolCalls.length + turn.toolCalls.length > MAX_AGENT_TOOL_CALLS) {
      return result(
        `Stopped: the assistant requested more than ${MAX_AGENT_TOOL_CALLS} tool calls. Approve any proposed changes in Settings > Inbox.`,
      )
    }
    history.push({ role: "assistant", content: turn.message || null, toolCalls: turn.toolCalls })
    for (const call of turn.toolCalls) {
      const outcome = await runTool(ctx, offered, call)
      if (outcome.ok) {
        toolCalls.push({ name: call.name, ok: true })
        collectChangesets(changesets, outcome.value)
        if (call.name === "content.create" || call.name === "content.update") {
          collectEntry(entries, outcome.value)
        }
      } else {
        toolCalls.push({ name: call.name, ok: false, error: outcome.error })
      }
      const content = outcome.ok
        ? JSON.stringify({ ok: true, result: outcome.value ?? null })
        : JSON.stringify({ ok: false, error: outcome.error })
      history.push({
        role: "tool",
        toolCallId: call.id,
        name: call.name,
        content: truncate(content),
      })
    }
  }
  return result(
    `Stopped after ${MAX_AGENT_ROUNDS} rounds: the assistant kept requesting tools. Approve any proposed changes in Settings > Inbox.`,
  )
}

export async function agentChat(
  ctx: ServiceContext,
  input: AgentChatInput,
): Promise<AgentChatResult> {
  return agentChatWithTransport(ctx, input, completeAgentTurn)
}
