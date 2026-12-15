// Browser client for the AI Builder endpoints (docs/09 §2.3, §5): plan a site from the brief and
// build/save the home design. Uses the same error envelope handling as the chat client.
import { msg } from "@wa/i18n"
import { AiChatError } from "./chat.ts"

export interface BuilderPlan {
  title: string
  tagline: string
  location?: string
  palette: { background: string; text: string; accent: string; muted: string }
  hero: { heading: string; subheading: string }
  sections: {
    heading: string
    body: string
    items?: { title: string; text: string }[]
  }[]
  pages?: { title: string; body: string }[]
}

export interface BuilderPlanResult {
  plan: BuilderPlan
  model: string
  fallback: boolean
}

interface Envelope<T> {
  success?: boolean
  data?: T
  error?: { code?: string; message?: string }
}

async function post<T>(path: string, body: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json", "X-WA-Request": "1" },
      body: JSON.stringify(body),
    })
  } catch {
    throw new AiChatError("AI_PROVIDER_UNREACHABLE", msg("The AI provider could not be reached."))
  }
  const payload = (await response.json().catch(() => null)) as Envelope<T> | null
  if (!response.ok || !payload?.success || !payload.data) {
    throw new AiChatError(
      payload?.error?.code ?? "AI_PROVIDER_ERROR",
      payload?.error?.message ?? msg("The AI provider returned an error."),
    )
  }
  return payload.data
}

export function requestBuilderPlan(brief: string, locale?: string): Promise<BuilderPlanResult> {
  return post<BuilderPlanResult>("/wa-api/ai/builder/plan", {
    brief,
    ...(locale ? { locale } : {}),
  })
}

export function requestBuilderBuild(
  brief: string,
  locale?: string,
  plan?: BuilderPlan | null,
): Promise<{ plan: BuilderPlan; design: { content: unknown[] }; steps: string[] }> {
  return post("/wa-api/ai/builder/build", {
    brief,
    ...(locale ? { locale } : {}),
    ...(plan ? { plan } : {}),
  })
}
