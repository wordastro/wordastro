// Browser client for the AI agent routes: chat turns, conversation history and the workspace
// listing. Replies may carry tool calls, changesets and created/changed entries.
import { msg } from "@wa/i18n"
import { AiChatError } from "./chat.ts"
import type { AgentChangeset, AgentEntry, AgentToolCall, ChatMessage } from "./texts.ts"

export interface AgentReply {
  message: string
  model: string
  toolCalls: AgentToolCall[]
  changesets: AgentChangeset[]
  entries: AgentEntry[]
  conversationId?: string
}

export interface AgentRequestOptions {
  locale?: string
  conversationId?: string
  pageId?: string
}

export interface AgentConversationSummary {
  id: string
  title: string
  updatedAt: string
}

export interface AgentConversationMessage {
  role: string
  text: string
  toolCalls?: AgentToolCall[]
  changesets?: AgentChangeset[]
  entries?: AgentEntry[]
  createdAt: string
}

export interface AgentConversationDetail {
  id: string
  title: string
  messages: AgentConversationMessage[]
}

export interface AgentWorkspaceDefinition {
  id: string
  name: string
  version: number
  status: string
  access: string
}

export interface AgentWorkspacePage {
  id: string
  title: string
  slug: string
  status: string
  forms: string[]
  auth: boolean
}

export interface AgentWorkspace {
  definitions: AgentWorkspaceDefinition[]
  pages: AgentWorkspacePage[]
}

interface AgentEnvelope<T> {
  success?: boolean
  data?: T
  error?: { code?: string; message?: string }
}

async function agentRequest<T>(
  path: string,
  init: RequestInit | undefined,
  emptyReply: string,
): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, {
      ...init,
      headers: { "X-WA-Request": "1", ...(init?.headers ?? {}) },
    })
  } catch {
    throw new AiChatError("AI_PROVIDER_UNREACHABLE", msg("The AI provider could not be reached."))
  }
  const body = (await response.json().catch(() => null)) as AgentEnvelope<T> | null
  if (!response.ok || !body?.success || body.data === undefined) {
    throw new AiChatError(
      body?.error?.code ?? "AI_PROVIDER_ERROR",
      body?.error?.message ?? msg(emptyReply),
    )
  }
  return body.data
}

export async function requestAgent(
  messages: ChatMessage[],
  options: AgentRequestOptions = {},
): Promise<AgentReply> {
  const body = JSON.stringify({
    ...(options.locale ? { locale: options.locale } : {}),
    ...(options.conversationId ? { conversationId: options.conversationId } : {}),
    ...(options.pageId ? { pageId: options.pageId } : {}),
    messages: messages.slice(-40).map((message) => ({
      role: message.from === "user" ? "user" : "assistant",
      content: message.text,
    })),
  })
  const data = await agentRequest<Partial<AgentReply>>(
    "/wa-api/ai/agent",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    },
    "The AI provider returned an error.",
  )
  const reply = data.message
  if (typeof reply !== "string" || !reply.trim()) {
    throw new AiChatError("AI_PROVIDER_ERROR", msg("The AI provider returned an empty reply."))
  }
  return {
    message: reply.trim(),
    model: typeof data.model === "string" ? data.model : "",
    toolCalls: Array.isArray(data.toolCalls) ? data.toolCalls : [],
    changesets: Array.isArray(data.changesets) ? data.changesets : [],
    entries: Array.isArray(data.entries) ? data.entries : [],
    ...(typeof data.conversationId === "string" ? { conversationId: data.conversationId } : {}),
  }
}

export function listConversations(): Promise<AgentConversationSummary[]> {
  return agentRequest<AgentConversationSummary[]>(
    "/wa-api/ai/conversations",
    { method: "GET" },
    "The AI provider returned an error.",
  )
}

export function getConversation(id: string): Promise<AgentConversationDetail> {
  return agentRequest<AgentConversationDetail>(
    `/wa-api/ai/conversations/${encodeURIComponent(id)}`,
    { method: "GET" },
    "The AI provider returned an error.",
  )
}

export function getWorkspace(): Promise<AgentWorkspace> {
  return agentRequest<AgentWorkspace>(
    "/wa-api/ai/workspace",
    { method: "GET" },
    "The AI provider returned an error.",
  )
}
