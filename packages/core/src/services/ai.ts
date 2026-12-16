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
  mode: z.enum(["builder", "assistant", "component"]).optional(),
  context: z.string().trim().max(4_000).optional(),
  locale: z.string().trim().min(2).max(35).optional(),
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
  /** Raw `WA_AI_MODEL` value when set (Workers AI uses its own default otherwise). */
  modelOverride: string | undefined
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

/** Shared request headers for OpenAI-compatible calls; OpenCode Go requires a session id. */
export function aiRequestHeaders(
  config: Pick<AiProviderConfig, "provider" | "key">,
  sessionId?: string,
): Record<string, string> {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    authorization: `Bearer ${config.key}`,
  }
  if (config.provider === "opencode-go") {
    headers["x-opencode-session"] = sessionId || crypto.randomUUID()
  }
  return headers
}

export async function aiProviderConfig(ctx: ServiceContext): Promise<AiProviderConfig> {
  const secrets = ctx.platform.secrets
  const read = async (name: string) => (await secrets.get(name))?.trim() || undefined
  const provider = (await read("WA_AI_PROVIDER")) ?? "9router"
  const keyName = aiKeyName(provider)
  const modelOverride = await read("WA_AI_MODEL")
  return {
    provider,
    baseUrl: (await read("WA_AI_BASE_URL")) ?? DEFAULT_BASE_URL,
    model: modelOverride ?? DEFAULT_MODEL,
    modelOverride,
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

function languageRule(locale: string | undefined): string {
  const code = locale?.toLowerCase() ?? "en"
  const preferred = code.startsWith("tr") ? "Turkish" : code.startsWith("en") ? "English" : code
  return `Write the entire reply in ${preferred} when the user's latest message is in ${preferred} or is a short UI label such as "What else can you do?" or "Change page layout". If the user clearly writes in another language, reply in that language. Never switch to an unrelated language. Use plain text only: no Markdown, no asterisks and no headings.`
}

function systemPrompt(
  mode: AiChatInput["mode"],
  context: string | undefined,
  locale: string | undefined,
): string {
  const rule = languageRule(locale)
  if (mode === "component") {
    return `You generate one restricted Astro component source file for the WordAstro template component subset. Reply with ONLY the .astro source code, without markdown fences or explanations. Allowed subset: frontmatter may contain only interface Props, type imports, default imports of .astro or .svelte components, and const { ... } = Astro.props with literal defaults. Markup allows HTML elements, {expressions}, class:list, slots and imported components. Expressions allow prop/member access, literals, ternaries, &&, ||, ??, !, comparisons, +, template literals, .map((item, index) => ...) and .length. Do not use function calls, new, assignments, <style>, set:html, event handler attributes, spreads or scripts. ${rule}`
  }
  if (mode === "builder") {
    return `You are the WordAstro AI website builder. Help the user describe their site (name, purpose, audience, location, pages, tone). Ask one or two concise follow-up questions at a time. When you know enough, summarize the site details as a short plain-text list. ${rule}`
  }
  const facts = [
    "You are the WordAstro AI site assistant inside the appearance editor.",
    rule,
    "Editor facts (only these controls exist; never mention panels or controls that are not listed):",
    "- Canvas: click text to edit inline; the block toolbar has Bold, Italic, Link, Move up/down (sections), Delete, and image Replace/Edit with AI; the top bar has Desktop/Tablet/Mobile preview, Undo/Redo, Save and Publish.",
    "- There is no Styles, Layout, or Fonts panel in this editor. Do not tell the user to open one.",
    "- The inserter (+) has Blocks, Components (T template or D deployed), Patterns (section templates and synced sections) and Media tabs. You cannot click them; name the component or pattern for the user to insert.",
    "- The section toolbar can create a synced section, detach a synced section and delete the section.",
    "- Entry editors (Posts/Pages) show custom fields in the Post tab; Markdown bodies support :field{name} and :::wa component blocks.",
    "- Color palettes can be applied by the user from the assistant's palette card (to the selected block or the whole site). You cannot apply changes directly; never claim that you changed the canvas.",
    "- When the user asks to add, insert, move or restyle something, state the exact target block and whether it should go before or after it (default: after the selected block), and ask if the target is unclear.",
  ]
  const state = context ? `Editor state:\n${context}` : "Editor state: no design details available."
  return `${facts.join("\n")}\n\n${state}`
}

export interface CompletionRequest {
  system: string
  messages: { role: "user" | "assistant"; content: string }[]
  maxTokens?: number
}

/** Calls the configured OpenAI-compatible provider with any system prompt (no capability check). */
export async function completeChat(
  ctx: ServiceContext,
  request: CompletionRequest,
): Promise<AiChatReply> {
  const config = await aiProviderConfig(ctx)
  if (!config.key) {
    throw new ServiceError(503, "AI_NOT_CONFIGURED", msg("No AI provider configured."))
  }
  const messages = [
    { role: "system", content: request.system },
    ...request.messages.map((item) => ({ role: item.role, content: item.content })),
  ]
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  let response: Response
  try {
    response = await fetch(`${config.baseUrl.replace(/\/+$/, "")}/chat/completions`, {
      method: "POST",
      headers: aiRequestHeaders(config),
      body: JSON.stringify({
        model: config.model,
        messages,
        max_tokens: request.maxTokens ?? 4096,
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

export async function chatWithAi(ctx: ServiceContext, input: AiChatInput): Promise<AiChatReply> {
  requireCan(ctx, "ai:use")
  const data = parseInput(aiChatSchema, input)
  return completeChat(ctx, {
    system: systemPrompt(data.mode, data.context, data.locale),
    messages: data.messages,
  })
}
