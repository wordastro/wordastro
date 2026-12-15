// Import a media file from a public URL (docs/09 §5 media.uploadFromUrl): validates every hop
// against private/loopback addresses, enforces the upload size limit and stores through uploadMedia.
import { ulid } from "@wa/db"
import { z } from "zod"
import { msg } from "../msg.ts"
import { parseInput, requireCan, type ServiceContext, ServiceError } from "./context.ts"
import { type MediaDetail, maxUploadSize, uploadMedia } from "./media.ts"
import { extensionOf, sanitizeFilename, sniffImage } from "./media-files.ts"

export const mediaFromUrlSchema = z.object({
  url: z.string().trim().min(1).max(2000),
  alt: z.string().trim().max(1000).optional(),
  title: z.string().trim().max(200).optional(),
})

export type MediaFromUrlInput = z.input<typeof mediaFromUrlSchema>

const MAX_REDIRECTS = 3
const TIMEOUT_MS = 30_000

function privateIpv4(host: string): boolean {
  if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) return false
  const parts = host.split(".").map(Number)
  if (parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return true
  const [a = 0, b = 0] = parts
  if (a === 0 || a === 10 || a === 127) return true
  if (a === 169 && b === 254) return true
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && b === 168) return true
  if (a === 100 && b >= 64 && b <= 127) return true
  if (a === 198 && (b === 18 || b === 19)) return true
  if (a >= 224) return true
  return false
}

function privateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "")
  if (host === "localhost" || host.endsWith(".localhost")) return true
  if (host.endsWith(".local") || host.endsWith(".internal")) return true
  if (privateIpv4(host)) return true
  if (host === "::1" || host === "::") return true
  if (host.startsWith("fc") || host.startsWith("fd") || host.startsWith("fe80")) return true
  if (host.startsWith("::ffff:")) return privateIpv4(host.slice(7))
  return false
}

/** Accepts public http(s) URLs on standard ports only (SSRF guard for user-supplied URLs). */
export function assertPublicUrl(raw: string): URL {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new ServiceError(422, "VALIDATION_ERROR", msg("Enter a valid URL."), {
      url: msg("Enter a valid URL."),
    })
  }
  const protocolOk = url.protocol === "http:" || url.protocol === "https:"
  const portOk = url.port === "" || url.port === "80" || url.port === "443"
  if (!protocolOk || !portOk || url.username || url.password || privateHost(url.hostname)) {
    throw new ServiceError(422, "VALIDATION_ERROR", msg("Use a public http or https URL."), {
      url: msg("Use a public http or https URL."),
    })
  }
  return url
}

function extensionFor(mime: string | null, pathname: string): string {
  const fromPath = extensionOf(sanitizeFilename(pathname))
  const allowed: Record<string, string[]> = {
    "image/png": ["png"],
    "image/jpeg": ["jpg", "jpeg"],
    "image/gif": ["gif"],
    "image/webp": ["webp"],
  }
  if (mime && allowed[mime]?.includes(fromPath)) return fromPath
  if (mime === "image/png") return "png"
  if (mime === "image/jpeg") return "jpg"
  if (mime === "image/gif") return "gif"
  if (mime === "image/webp") return "webp"
  return fromPath || "png"
}

async function fetchRemoteImage(
  start: URL,
  maxBytes: number,
): Promise<{ bytes: Uint8Array; type: string; finalUrl: string }> {
  let current = start
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
    let response: Response
    try {
      response = await fetch(current, { redirect: "manual", signal: controller.signal })
    } catch {
      clearTimeout(timer)
      throw new ServiceError(502, "FETCH_FAILED", msg("The image URL could not be loaded."))
    }
    clearTimeout(timer)
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location")
      if (!location || hop === MAX_REDIRECTS) {
        throw new ServiceError(502, "FETCH_FAILED", msg("The image URL redirected too many times."))
      }
      current = assertPublicUrl(new URL(location, current).toString())
      continue
    }
    if (!response.ok) {
      throw new ServiceError(502, "FETCH_FAILED", msg("The image URL could not be loaded."))
    }
    const type =
      (response.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase() ?? ""
    if (!type.startsWith("image/")) {
      throw new ServiceError(422, "VALIDATION_ERROR", msg("The URL does not point to an image."))
    }
    const length = Number(response.headers.get("content-length") ?? 0)
    if (Number.isFinite(length) && length > maxBytes) {
      throw new ServiceError(
        413,
        "PAYLOAD_TOO_LARGE",
        msg("The file exceeds the maximum upload size."),
      )
    }
    const bytes = new Uint8Array(await response.arrayBuffer())
    if (bytes.byteLength > maxBytes) {
      throw new ServiceError(
        413,
        "PAYLOAD_TOO_LARGE",
        msg("The file exceeds the maximum upload size."),
      )
    }
    return { bytes, type, finalUrl: current.toString() }
  }
  throw new ServiceError(502, "FETCH_FAILED", msg("The image URL redirected too many times."))
}

/** Downloads an image URL and stores it in the media library. */
export async function uploadMediaFromUrl(
  ctx: ServiceContext,
  input: MediaFromUrlInput,
): Promise<MediaDetail> {
  requireCan(ctx, "media:upload")
  const data = parseInput(mediaFromUrlSchema, input)
  const url = assertPublicUrl(data.url)
  const limit = await maxUploadSize(ctx.platform)
  const { bytes, finalUrl } = await fetchRemoteImage(url, limit)
  const mime = sniffImage(bytes)
  if (!mime) {
    throw new ServiceError(
      422,
      "VALIDATION_ERROR",
      msg("The URL does not point to a supported image."),
    )
  }
  const ext = extensionFor(mime, url.pathname)
  const file = new File([bytes as BlobPart], `imported-${ulid().toLowerCase()}.${ext}`, {
    type: mime,
  })
  return uploadMedia(ctx, file, {
    title: data.title || data.alt || "Imported image",
    ...(data.alt ? { alt: data.alt } : {}),
    meta: { source_url: finalUrl },
  }) as Promise<MediaDetail>
}
