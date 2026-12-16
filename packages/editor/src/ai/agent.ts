// Browser client for the AI agent route (`POST /wa-api/ai/agent`). It returns the assistant
// reply plus tool calls and proposed changesets; approvals still happen in Settings > Inbox.
import { msg } from "@wa/i18n"
import { AiChatError } from "./chat.ts"
import type { AgentChangeset, AgentToolCall, ChatMessage } from "./texts.ts"

export interface AgentReply {
  message: string
  model: string
  toolCalls: AgentToolCall[]
  changesets: AgentChangeset[]
}

interface AgentEnvelope {
  success?: boolean
  data?: Partial<AgentReply>
  error?: { code?: string; message?: string }
}

export async function requestAgent(messages: ChatMessage[], locale?: string): Promise<AgentReply> {
  let response: Response
  try {
    response = await fetch("/wa-api/ai/agent", {
      method: "POST",
      headers: { "content-type": "application/json", "X-WA-Request": "1" },
      body: JSON.stringify({
        ...(locale ? { locale } : {}),
        messages: messages.slice(-40).map((message) => ({
          role: message.from === "user" ? "user" : "assistant",
          content: message.text,
        })),
      }),
    })
  } catch {
    throw new AiChatError("AI_PROVIDER_UNREACHABLE", msg("The AI provider could not be reached."))
  }
  const body = (await response.json().catch(() => null)) as AgentEnvelope | null
  if (!response.ok || !body?.success || !body.data) {
    throw new AiChatError(
      body?.error?.code ?? "AI_PROVIDER_ERROR",
      body?.error?.message ?? msg("The AI provider returned an error."),
    )
  }
  const reply = body.data.message
  if (typeof reply !== "string" || !reply.trim()) {
    throw new AiChatError("AI_PROVIDER_ERROR", msg("The AI provider returned an empty reply."))
  }
  return {
    message: reply.trim(),
    model: typeof body.data.model === "string" ? body.data.model : "",
    toolCalls: Array.isArray(body.data.toolCalls) ? body.data.toolCalls : [],
    changesets: Array.isArray(body.data.changesets) ? body.data.changesets : [],
  }
}
