// Browser client for the AI image endpoints (`POST /wa-api/media/generate`,
// `POST /wa-api/media/:id/edit`); returns the new media item so the editor can apply it.
import { AiChatError } from "./chat.ts"

export interface GeneratedImage {
  id: string
  url: string
  alt: string | null
}

interface ImageEnvelope {
  success?: boolean
  data?: { items?: { id?: unknown; url?: unknown; alt?: unknown }[] }
  error?: { code?: string; message?: string }
}

/** Media URLs look like `/wa-media/2026/12/<ulid>-name.png`; recover the library id if present. */
export function mediaIdFromUrl(url: string): string | null {
  const match = /\/wa-media\/\d{4}\/\d{2}\/([0-9a-z]{26})-/i.exec(url)
  return match?.[1] ? match[1].toUpperCase() : null
}

export async function requestImageEdit(options: {
  prompt: string
  mediaId?: string | null
  alt?: string
}): Promise<GeneratedImage> {
  const path = options.mediaId
    ? `/wa-api/media/${encodeURIComponent(options.mediaId)}/edit`
    : "/wa-api/media/generate"
  const payload = options.mediaId
    ? { prompt: options.prompt }
    : { prompt: options.prompt, ...(options.alt ? { alt: options.alt } : {}) }
  let response: Response
  try {
    response = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json", "X-WA-Request": "1" },
      body: JSON.stringify(payload),
    })
  } catch {
    throw new AiChatError("AI_PROVIDER_UNREACHABLE", "The AI provider could not be reached.")
  }
  const body = (await response.json().catch(() => null)) as ImageEnvelope | null
  if (!response.ok || !body?.success) {
    throw new AiChatError(
      body?.error?.code ?? "AI_PROVIDER_ERROR",
      body?.error?.message ?? "The image provider returned an error.",
    )
  }
  const item = body.data?.items?.[0]
  if (!item || typeof item.id !== "string" || typeof item.url !== "string") {
    throw new AiChatError("AI_PROVIDER_ERROR", "The image provider returned no image.")
  }
  return { id: item.id, url: item.url, alt: typeof item.alt === "string" ? item.alt : null }
}
