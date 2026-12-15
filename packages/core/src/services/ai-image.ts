// AI image generation and editing (docs/09 §2.6, AIB9): calls the configured OpenAI-compatible
// provider (`/images/generations`, `/images/edits`), stores the returned images in the media
// library and marks them `meta.ai_generated` (docs/09 §5 media.generate / media.edit).
import { ulid } from "@wa/db"
import { z } from "zod"
import { msg } from "../msg.ts"
import { aiProviderConfig } from "./ai.ts"
import { parseInput, requireCan, type ServiceContext, ServiceError } from "./context.ts"
import { getMedia, type MediaDetail, uploadMedia } from "./media.ts"
import { sniffImage } from "./media-files.ts"

export const IMAGE_ASPECT_RATIOS = ["1:1", "16:9", "9:16", "4:3", "3:4"] as const
const SIZES: Record<(typeof IMAGE_ASPECT_RATIOS)[number], string> = {
  "1:1": "1024x1024",
  "16:9": "1536x1024",
  "9:16": "1024x1536",
  "4:3": "1536x1024",
  "3:4": "1024x1536",
}

export const imageGenerateSchema = z.object({
  prompt: z.string().trim().min(1).max(4000),
  style: z.string().trim().max(60).optional(),
  aspectRatio: z.enum(IMAGE_ASPECT_RATIOS).default("1:1"),
  count: z.number().int().min(1).max(4).default(1),
  alt: z.string().trim().max(1000).optional(),
})

export const imageEditSchema = z.object({
  prompt: z.string().trim().min(1).max(3000),
  aspectRatio: z.enum(IMAGE_ASPECT_RATIOS).optional(),
})

export type ImageGenerateInput = z.input<typeof imageGenerateSchema>
export type ImageEditInput = z.input<typeof imageEditSchema>

export interface ImageResult {
  items: MediaDetail[]
  model: string
  provider: string
}

interface ProviderImage {
  b64_json?: string
  url?: string
  revised_prompt?: string
}

interface ImageProviderConfig {
  provider: string
  baseUrl: string
  model: string
  key: string
}

const TIMEOUT_MS = 120_000

async function imageConfig(ctx: ServiceContext): Promise<ImageProviderConfig> {
  const base = await aiProviderConfig(ctx)
  if (!base.key) throw new ServiceError(503, "AI_NOT_CONFIGURED", msg("No AI provider configured."))
  const read = async (name: string) => (await ctx.platform.secrets.get(name))?.trim() || undefined
  return {
    provider: base.provider,
    baseUrl: (await read("WA_AI_IMAGE_BASE_URL")) ?? base.baseUrl,
    model: (await read("WA_AI_IMAGE_MODEL")) ?? base.model,
    key: base.key,
  }
}

function styledPrompt(prompt: string, style: string | undefined): string {
  if (!style || style === "natural" || style === "vivid") return prompt
  return `${style} style: ${prompt}`
}

async function providerCall(
  config: ImageProviderConfig,
  path: string,
  init: RequestInit,
): Promise<ProviderImage[]> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  let response: Response
  try {
    response = await fetch(`${config.baseUrl.replace(/\/+$/, "")}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${config.key}`, ...(init.headers ?? {}) },
      signal: controller.signal,
    })
  } catch (error) {
    clearTimeout(timer)
    if (controller.signal.aborted) {
      throw new ServiceError(504, "AI_TIMEOUT", msg("The AI provider timed out."))
    }
    throw new ServiceError(
      502,
      "AI_PROVIDER_ERROR",
      error instanceof Error ? error.message : msg("The AI provider is unreachable."),
    )
  }
  clearTimeout(timer)
  if (!response.ok) {
    const detail = (await response.text().catch(() => "")).slice(0, 300)
    throw new ServiceError(
      502,
      "AI_PROVIDER_ERROR",
      detail ? `Image provider error: ${detail}` : msg("The image provider returned an error."),
    )
  }
  const body = (await response.json().catch(() => null)) as { data?: ProviderImage[] } | null
  const images = (body?.data ?? []).filter((item): item is ProviderImage =>
    Boolean(item?.b64_json || item?.url),
  )
  if (images.length === 0) {
    throw new ServiceError(502, "AI_PROVIDER_ERROR", msg("The image provider returned no image."))
  }
  return images
}

function decodeBase64(value: string): Uint8Array {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}

async function fetchImageUrl(url: string): Promise<Uint8Array> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const response = await fetch(url, { signal: controller.signal })
    if (!response.ok) {
      throw new ServiceError(502, "AI_PROVIDER_ERROR", msg("The generated image URL failed."))
    }
    return new Uint8Array(await response.arrayBuffer())
  } catch (error) {
    if (error instanceof ServiceError) throw error
    throw new ServiceError(502, "AI_PROVIDER_ERROR", msg("The generated image URL failed."))
  } finally {
    clearTimeout(timer)
  }
}

async function imageBytes(image: ProviderImage): Promise<Uint8Array> {
  if (image.b64_json) return decodeBase64(image.b64_json)
  return fetchImageUrl(image.url ?? "")
}

async function storeImage(
  ctx: ServiceContext,
  bytes: Uint8Array,
  meta: Record<string, unknown>,
  alt?: string,
): Promise<MediaDetail> {
  const mime = sniffImage(bytes)
  if (!mime) {
    throw new ServiceError(
      502,
      "AI_PROVIDER_ERROR",
      msg("The image provider returned an unsupported image."),
    )
  }
  const ext = mime === "image/jpeg" ? "jpg" : (mime.split("/")[1] ?? "png")
  const file = new File([bytes as BlobPart], `ai-generated-${ulid()}.${ext}`, { type: mime })
  const uploaded = await uploadMedia(ctx, file, {
    title: alt?.slice(0, 200) || "AI generated image",
    ...(alt ? { alt } : {}),
    meta,
  })
  return getMedia(ctx, uploaded.id)
}

/** Generates one or more images from a text prompt and adds them to the media library. */
export async function generateImage(
  ctx: ServiceContext,
  input: ImageGenerateInput,
): Promise<ImageResult> {
  requireCan(ctx, "ai:use")
  requireCan(ctx, "media:upload")
  const data = parseInput(imageGenerateSchema, input)
  const config = await imageConfig(ctx)
  const body: Record<string, unknown> = {
    model: config.model,
    prompt: styledPrompt(data.prompt, data.style),
    n: data.count,
    size: SIZES[data.aspectRatio],
    response_format: "b64_json",
  }
  if (data.style === "natural" || data.style === "vivid") body.style = data.style
  const images = await providerCall(config, "/images/generations", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })
  const items: MediaDetail[] = []
  for (const image of images.slice(0, data.count)) {
    const bytes = await imageBytes(image)
    items.push(
      await storeImage(
        ctx,
        bytes,
        {
          ai_generated: true,
          ai_prompt: data.prompt,
          ai_provider: config.provider,
          ai_model: config.model,
          ...(image.revised_prompt ? { ai_revised_prompt: image.revised_prompt } : {}),
        },
        data.alt,
      ),
    )
  }
  return { items, model: config.model, provider: config.provider }
}

/** Edits an existing media image with a prompt and adds the result as a new library item. */
export async function editImage(
  ctx: ServiceContext,
  mediaId: string,
  input: ImageEditInput,
): Promise<ImageResult> {
  requireCan(ctx, "ai:use")
  requireCan(ctx, "media:upload")
  const data = parseInput(imageEditSchema, input)
  const config = await imageConfig(ctx)
  const source = await getMedia(ctx, mediaId)
  const stored = await ctx.platform.storage.get(source.storageKey)
  if (!stored) throw new ServiceError(404, "NOT_FOUND", msg("Media file not found."))
  const form = new FormData()
  form.append("image", new File([stored.data as BlobPart], source.filename, { type: source.mime }))
  form.append("model", config.model)
  form.append("prompt", styledPrompt(data.prompt, undefined))
  form.append("size", SIZES[data.aspectRatio ?? "1:1"])
  form.append("response_format", "b64_json")
  const images = await providerCall(config, "/images/edits", { method: "POST", body: form })
  const image = images[0]
  if (!image)
    throw new ServiceError(502, "AI_PROVIDER_ERROR", msg("The image provider returned no image."))
  const bytes = await imageBytes(image)
  const item = await storeImage(
    ctx,
    bytes,
    {
      ai_generated: true,
      ai_edited_from: mediaId,
      ai_prompt: data.prompt,
      ai_provider: config.provider,
      ai_model: config.model,
      ...(image.revised_prompt ? { ai_revised_prompt: image.revised_prompt } : {}),
    },
    source.alt ?? undefined,
  )
  return { items: [item], model: config.model, provider: config.provider }
}
