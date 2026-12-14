// OpenAI-compatible AI chat provider (docs/09 §1.1): the provider, base URL and model come from
// `WA_AI_*` options; the API key stays in platform secrets (`WA_AI_<PROVIDER>_KEY` or
// `WA_AI_API_KEY`). 9router's `/v1/chat/completions` is the default compatible endpoint.
import { z } from "zod"
import { msg } from "../msg.ts"
import { parseInput, requireCan, type ServiceContext, ServiceError } from "./context.ts"

export const aiChatSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(20_000),
      }),
    )
    .min(1)
    .max(40),
  mode: z.enum(["builder", "assistant"]).optional(),
  context: z.string().trim().max(4_000).optional(),
})

export type AiChatInput = z.infer<typeof aiChatSchema>

export interface AiChatReply {
  message: string
  model: string
}

export interface AiProviderConfig {
  provider: string
  baseUrl: string
  model: string
  key: string | undefined
}

interface CompletionResponse {
  model?: string
  choices?: { message?: { content?: string | null } }[]
}

const DEFAULT_BASE_URL = "http://127.0.0.1:20128/v1"
const DEFAULT_MODEL = "ocg/deepseek-v4.1-flash"
const TIMEOUT_MS = 60_000

/** `WA_AI_9ROUTER_KEY` for provider `9router`, with `WA_AI_API_KEY` as the generic fallback. */
export function aiKeyName(provider: string): string {
  return `WA_AI_${provider.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}_KEY`
}

export async function aiProviderConfig(ctx: ServiceContext): Promise<AiProviderConfig> {
  const secrets = ctx.platform.secrets
  const read = async (name: string) => (await secrets.get(name))?.trim() || undefined
  const provider = (await read("WA_AI_PROVIDER")) ?? "9router"
  const keyName = aiKeyName(provider)
  return {
    provider,
    baseUrl: (await read("WA_AI_BASE_URL")) ?? DEFAULT_BASE_URL,
    model: (await read("WA_AI_MODEL")) ?? DEFAULT_MODEL,
    key: (await read(keyName)) ?? (await read("WA_AI_API_KEY")),
  }
}

/** 9router appends `data: [DONE]` after the JSON object (sometimes without a newline). */
export function parseCompletion(raw: string): CompletionResponse | null {
  const text = raw.trim()
  const attempt = (candidate: string): CompletionResponse | null => {
    try {
      const parsed: unknown = JSON.parse(candidate)
      return parsed && typeof parsed === "object" ? (parsed as CompletionResponse) : null
    } catch {
      return null
    }
  }
  const direct = attempt(text)
  if (direct) return direct
  let marker = text.lastIndexOf("data:")
  while (marker > 0) {
    const parsed = attempt(text.slice(0, marker).trim())
    if (parsed) return parsed
    marker = text.lastIndexOf("data:", marker - 1)
  }
  for (const line of text.split(/\r?\n/).reverse()) {
    const trimmed = line.trim()
    if (!trimmed.startsWith("data:")) continue
    const payload = trimmed.slice(5).trim()
    if (payload && payload !== "[DONE]") {
      const parsed = attempt(payload)
      if (parsed) return parsed
    }
  }
  return null
}

function systemPrompt(mode: AiChatInput["mode"], context: string | undefined): string {
  const base =
    mode === "builder"
      ? "You are the WordAstro AI website builder. Help the user describe their site (name, purpose, audience, location, pages, tone). Ask one or two concise follow-up questions at a time. When you know enough, summarize the site details as a short plain-text list. Reply in the language the user writes in, with plain text only."
      : "You are the WordAstro AI site assistant inside the appearance editor. Give concise, practical suggestions for editing this site's pages, blocks, styles and menus. Reply in the language the user writes in, with plain text only."
  return context ? `${base}\n\nSelected block: ${context}` : base
}

export async function chatWithAi(ctx: ServiceContext, input: AiChatInput): Promise<AiChatReply> {
  requireCan(ctx, "ai:use")
  const data = parseInput(aiChatSchema, input)
  const config = await aiProviderConfig(ctx)
  if (!config.key) {
    throw new ServiceError(503, "AI_NOT_CONFIGURED", msg("No AI provider configured."))
  }
  const messages = [
    { role: "system", content: systemPrompt(data.mode, data.context) },
    ...data.messages.map((item) => ({ role: item.role, content: item.content })),
  ]
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  let response: Response
  try {
    response = await fetch(`${config.baseUrl.replace(/\/+$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${config.key}`,
      },
      body: JSON.stringify({ model: config.model, messages, max_tokens: 4096 }),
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
  const payload = parseCompletion(await response.text())
  const content = payload?.choices?.[0]?.message?.content
  if (typeof content !== "string" || !content.trim()) {
    throw new ServiceError(
      502,
      "AI_PROVIDER_ERROR",
      msg("The AI provider returned an empty reply."),
    )
  }
  return {
    message: content.trim(),
    model: typeof payload?.model === "string" ? payload.model : config.model,
  }
}
