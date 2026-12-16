// AI agent loop: offers the allowlisted registry tools over an OpenAI-compatible or
// Workers AI transport, runs tool calls with `ctx.ai` guards, and reports created changesets.
import { z } from "zod"
import contactForm from "../definitions/fixtures/contact-form.json" with { type: "json" }
import { availableTools, callTool, toolSchema } from "./ai-tools.ts"
import {
  type AgentMessage,
  type AgentToolCall,
  type AgentToolSpec,
  type AgentTransport,
  completeAgentTurn,
} from "./ai-transport.ts"
import { parseInput, requireCan, type ServiceContext, ServiceError } from "./context.ts"

export const MAX_AGENT_ROUNDS = 6
export const MAX_AGENT_TOOL_CALLS = 10
const MAX_TOOL_RESULT_CHARS = 8 * 1024

export const AGENT_TOOL_ALLOWLIST = [
  "providers.list",
  "providers.describe",
  "definitions.draft",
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

export interface AgentChatResult {
  message: string
  model: string
  toolCalls: AgentToolResult[]
  changesets: AgentChangesetRef[]
}

function systemPrompt(locale: string | undefined): string {
  return [
    "You are the WordAstro AI site assistant and can call the provided tools.",
    locale
      ? `Reply in the user's language (locale ${locale}); use plain text.`
      : "Reply in the user's language; use plain text.",
    "A definition is a versioned JSON document with `collections` (field schemas such as text, email, textarea) and `actions` (steps that validate, insert, query, call email.send, emit or respond).",
    "Recipients must be a literal address or omitted; never invent placeholders.",
    "Always use definitions.draft to propose definitions; never claim a definition is active. Tell the user to approve it in Settings > Inbox.",
    "Contact Form example definition:",
    JSON.stringify(contactForm),
  ].join("\n")
}

function toolSpecs(tools: ReturnType<typeof availableTools>): AgentToolSpec[] {
  return tools.map((tool) => {
    const schema = toolSchema(tool)
    return { name: schema.name, description: schema.description, parameters: schema.inputSchema }
  })
}

function truncate(text: string): string {
  return text.length > MAX_TOOL_RESULT_CHARS ? text.slice(0, MAX_TOOL_RESULT_CHARS) : text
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

async function runTool(
  ctx: ServiceContext,
  offered: Set<string>,
  call: AgentToolCall,
): Promise<{ ok: true; value: unknown } | { ok: false; error: string }> {
  if (!offered.has(call.name)) return { ok: false, error: `Tool not available: ${call.name}` }
  try {
    return { ok: true, value: await callTool(ctx, call.name, call.arguments) }
  } catch (error) {
    if (error instanceof ServiceError) return { ok: false, error: error.message }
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
  let model = ""

  for (let round = 0; round < MAX_AGENT_ROUNDS; round++) {
    const turn = await transport(ctx, {
      system: systemPrompt(data.locale),
      messages: history,
      tools: specs,
    })
    model = turn.model || model
    if (turn.toolCalls.length === 0) {
      return { message: turn.message, model, toolCalls, changesets: [...changesets.values()] }
    }
    if (toolCalls.length + turn.toolCalls.length > MAX_AGENT_TOOL_CALLS) {
      return {
        message: `Stopped: the assistant requested more than ${MAX_AGENT_TOOL_CALLS} tool calls. Approve any proposed changes in Settings > Inbox.`,
        model,
        toolCalls,
        changesets: [...changesets.values()],
      }
    }
    history.push({ role: "assistant", content: turn.message || null, toolCalls: turn.toolCalls })
    for (const call of turn.toolCalls) {
      const outcome = await runTool(ctx, offered, call)
      if (outcome.ok) {
        toolCalls.push({ name: call.name, ok: true })
        collectChangesets(changesets, outcome.value)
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
  return {
    message: `Stopped after ${MAX_AGENT_ROUNDS} rounds: the assistant kept requesting tools. Approve any proposed changes in Settings > Inbox.`,
    model,
    toolCalls,
    changesets: [...changesets.values()],
  }
}

export async function agentChat(
  ctx: ServiceContext,
  input: AgentChatInput,
): Promise<AgentChatResult> {
  return agentChatWithTransport(ctx, input, completeAgentTurn)
}
