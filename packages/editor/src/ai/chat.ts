// Browser client for the admin AI chat route (`POST /wa-api/ai/chat`). Messages are plain
// user/assistant turns; provider credentials never leave the server.
import { msg } from "@wa/i18n"
import { type ChatMessage, NO_PROVIDER } from "./texts.ts"

export class AiChatError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = "AiChatError"
  }
}

interface ChatEnvelope {
  success?: boolean
  data?: { message?: unknown }
  error?: { code?: string; message?: string }
}

export interface ChatRequestOptions {
  mode?: "builder" | "assistant" | "component"
  context?: string
  locale?: string
}

export async function requestChat(
  messages: ChatMessage[],
  options: ChatRequestOptions = {},
): Promise<string> {
  let response: Response
  try {
    response = await fetch("/wa-api/ai/chat", {
      method: "POST",
      headers: { "content-type": "application/json", "X-WA-Request": "1" },
      body: JSON.stringify({
        mode: options.mode ?? "assistant",
        ...(options.context ? { context: options.context } : {}),
        ...(options.locale ? { locale: options.locale } : {}),
        messages: messages.slice(-40).map((message) => ({
          role: message.from === "user" ? "user" : "assistant",
          content: message.text,
        })),
      }),
    })
  } catch {
    throw new AiChatError("AI_PROVIDER_UNREACHABLE", msg("The AI provider could not be reached."))
  }
  const body = (await response.json().catch(() => null)) as ChatEnvelope | null
  if (!response.ok || !body?.success) {
    throw new AiChatError(
      body?.error?.code ?? "AI_PROVIDER_ERROR",
      body?.error?.message ?? msg("The AI provider returned an error."),
    )
  }
  const reply = body.data?.message
  if (typeof reply !== "string" || !reply.trim()) {
    throw new AiChatError("AI_PROVIDER_ERROR", msg("The AI provider returned an empty reply."))
  }
  return reply.trim()
}

export function chatErrorText(error: unknown, t: (message: string) => string): string {
  if (error instanceof AiChatError && error.code === "AI_NOT_CONFIGURED") return t(NO_PROVIDER)
  if (error instanceof AiChatError) return t(error.message)
  if (error instanceof Error && error.message) return t(error.message)
  return t(msg("The AI provider could not be reached."))
}
