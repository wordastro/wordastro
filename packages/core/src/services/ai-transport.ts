// Agent model transport: OpenAI-compatible `/chat/completions` with tool calls, or the
// Cloudflare Workers AI binding exposed on the platform (`platform.ai`).
import { msg } from "../msg.ts"
import { type AiProviderConfig, aiProviderConfig, aiRequestHeaders } from "./ai.ts"
import { type ServiceContext, ServiceError } from "./context.ts"

export const WORKERS_AI_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast"
const TIMEOUT_MS = 60_000

export interface AgentToolCall {
  id: string
  name: string
  arguments: unknown
}

export interface AgentToolSpec {
  name: string
  description: string
  parameters: unknown
}

export type AgentMessage =
  | { role: "user" | "assistant"; content: string }
  | {
      role: "assistant"
      content: string | null
      toolCalls: AgentToolCall[]
      reasoning?: string
    }
  | { role: "tool"; toolCallId: string; name: string; content: string }

export interface AgentTurnRequest {
  system: string
  messages: AgentMessage[]
  tools: AgentToolSpec[]
  /** Stable identifier for the whole agent run (used by OpenCode Go session header). */
  sessionId?: string
}

export interface AgentTurn {
  message: string
  toolCalls: AgentToolCall[]
  model: string
  reasoning?: string
}

export type AgentTransport = (ctx: ServiceContext, request: AgentTurnRequest) => Promise<AgentTurn>

function parseArguments(value: unknown): unknown {
  if (typeof value === "string") {
    try {
      return JSON.parse(value)
    } catch {
      return {}
    }
  }
  return value && typeof value === "object" ? value : {}
}

function toolCallsFrom(value: unknown): AgentToolCall[] {
  if (!Array.isArray(value)) return []
  const calls: AgentToolCall[] = []
  for (const [index, item] of value.entries()) {
    if (!item || typeof item !== "object") continue
    const raw = item as Record<string, unknown>
    const fn =
      raw.function && typeof raw.function === "object"
        ? (raw.function as Record<string, unknown>)
        : undefined
    const name =
      typeof fn?.name === "string" ? fn.name : typeof raw.name === "string" ? raw.name : ""
    if (!name) continue
    const rawArguments = fn?.arguments ?? raw.arguments
    calls.push({
      id: typeof raw.id === "string" && raw.id ? raw.id : `call_${index + 1}`,
      name,
      arguments: parseArguments(rawArguments),
    })
  }
  return calls
}

function textToolCall(content: string, toolNames?: string[]): AgentToolCall | null {
  if (!content.startsWith("{")) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(content)
  } catch {
    return null
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null
  const record = parsed as Record<string, unknown>
  const name = record.name
  const args = record.parameters ?? record.arguments
  if (typeof name !== "string" || !name) return null
  if (!args || typeof args !== "object" || Array.isArray(args)) return null
  if (toolNames && !toolNames.includes(name)) return null
  return { id: "call_1", name, arguments: args }
}

/** Parses both OpenAI `choices[0].message.tool_calls` and Workers AI `{response, tool_calls}`. */
export function parseAgentReply(
  raw: unknown,
  fallbackModel: string,
  toolNames?: string[],
): AgentTurn | null {
  let payload = raw
  if (typeof raw === "string") {
    try {
      payload = JSON.parse(raw)
    } catch {
      return null
    }
  }
  if (!payload || typeof payload !== "object") return null
  const record = payload as Record<string, unknown>
  const model = typeof record.model === "string" && record.model ? record.model : fallbackModel
  const choices = Array.isArray(record.choices) ? record.choices : undefined
  if (choices) {
    const first =
      choices[0] && typeof choices[0] === "object"
        ? (choices[0] as Record<string, unknown>)
        : undefined
    const message =
      first?.message && typeof first.message === "object"
        ? (first.message as Record<string, unknown>)
        : {}
    const content = typeof message.content === "string" ? message.content.trim() : ""
    const toolCalls = toolCallsFrom(message.tool_calls)
    const reasoning =
      typeof message.reasoning_content === "string" && message.reasoning_content
        ? message.reasoning_content
        : undefined
    if (!toolCalls.length) {
      const call = textToolCall(content, toolNames)
      if (call) return { message: "", toolCalls: [call], model }
    }
    return { message: content, toolCalls, model, ...(reasoning ? { reasoning } : {}) }
  }
  const content =
    typeof record.response === "string"
      ? record.response.trim()
      : typeof record.content === "string"
        ? record.content.trim()
        : ""
  const toolCalls = toolCallsFrom(record.tool_calls)
  if (!toolCalls.length) {
    const call = textToolCall(content, toolNames)
    if (call) return { message: "", toolCalls: [call], model }
  }
  return { message: content, toolCalls, model }
}

function toolDefinitions(tools: AgentToolSpec[]) {
  return tools.map((tool) => ({
    type: "function",
    function: { name: tool.name, description: tool.description, parameters: tool.parameters },
  }))
}

function wireMessages(system: string, messages: AgentMessage[]) {
  return [
    { role: "system", content: system },
    ...messages.map((message) => {
      if (message.role === "tool") {
        return {
          role: "tool",
          tool_call_id: message.toolCallId,
          name: message.name,
          content: message.content,
        }
      }
      if ("toolCalls" in message) {
        return {
          role: "assistant",
          content: message.content ?? "",
          ...(message.reasoning ? { reasoning_content: message.reasoning } : {}),
          tool_calls: message.toolCalls.map((call) => ({
            id: call.id,
            type: "function",
            function: { name: call.name, arguments: JSON.stringify(call.arguments ?? {}) },
          })),
        }
      }
      return { role: message.role, content: message.content }
    }),
  ]
}

function configError(config: AiProviderConfig, ctx: ServiceContext): ServiceError | null {
  if (config.key || ctx.platform.ai) return null
  return new ServiceError(503, "AI_NOT_CONFIGURED", msg("No AI provider configured."))
}

async function openAiTurn(request: AgentTurnRequest, config: AiProviderConfig): Promise<AgentTurn> {
  if (!config.key) {
    throw new ServiceError(503, "AI_NOT_CONFIGURED", msg("No AI provider configured."))
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  let response: Response
  try {
    response = await fetch(`${config.baseUrl.replace(/\/+$/, "")}/chat/completions`, {
      method: "POST",
      headers: aiRequestHeaders(config, request.sessionId),
      body: JSON.stringify({
        model: config.model,
        messages: wireMessages(request.system, request.messages),
        tools: toolDefinitions(request.tools),
        tool_choice: "auto",
        max_tokens: 4096,
      }),
      signal: controller.signal,
    })
  } catch (error) {
    console.error("AI provider request failed", error instanceof Error ? error.name : "error")
    throw new ServiceError(502, "AI_PROVIDER_ERROR", msg("The AI provider could not be reached."))
  } finally {
    clearTimeout(timer)
  }
  if (!response.ok) {
    console.error(`AI provider returned HTTP ${response.status}`)
    throw new ServiceError(502, "AI_PROVIDER_ERROR", msg("The AI provider returned an error."))
  }
  const turn = parseAgentReply(
    await response.text(),
    config.model,
    request.tools.map((tool) => tool.name),
  )
  if (!turn || (!turn.message && turn.toolCalls.length === 0)) {
    throw new ServiceError(
      502,
      "AI_PROVIDER_ERROR",
      msg("The AI provider returned an empty reply."),
    )
  }
  return turn
}

async function workersAiTurn(
  ctx: ServiceContext,
  request: AgentTurnRequest,
  config: AiProviderConfig,
): Promise<AgentTurn> {
  const binding = ctx.platform.ai
  if (!binding) {
    throw new ServiceError(503, "AI_NOT_CONFIGURED", msg("No AI provider configured."))
  }
  const model = config.modelOverride ?? WORKERS_AI_MODEL
  let result: unknown
  try {
    result = await binding.run(model, {
      messages: wireMessages(request.system, request.messages),
      tools: toolDefinitions(request.tools),
      max_tokens: 4096,
    })
  } catch (error) {
    console.error("Workers AI request failed", error instanceof Error ? error.name : "error")
    throw new ServiceError(502, "AI_PROVIDER_ERROR", msg("The AI provider could not be reached."))
  }
  const turn = parseAgentReply(
    result,
    model,
    request.tools.map((tool) => tool.name),
  )
  if (!turn || (!turn.message && turn.toolCalls.length === 0)) {
    throw new ServiceError(
      502,
      "AI_PROVIDER_ERROR",
      msg("The AI provider returned an empty reply."),
    )
  }
  return turn
}

/** Picks Workers AI when requested or when no API key is configured but the binding exists. */
export async function completeAgentTurn(
  ctx: ServiceContext,
  request: AgentTurnRequest,
): Promise<AgentTurn> {
  const config = await aiProviderConfig(ctx)
  const missing = configError(config, ctx)
  if (missing) throw missing
  if (config.provider === "workers-ai" || !config.key) {
    return workersAiTurn(ctx, request, config)
  }
  return openAiTurn(request, config)
}
