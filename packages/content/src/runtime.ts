import type { Platform } from "@wa/platform"
import type { WaEntry, WaEntryData, WaRendered } from "./entry.ts"

type RenderMarkdown = (data: WaEntryData) => Promise<WaRendered | undefined>

let resolvePlatform: (() => Promise<Platform>) | null = null
let renderMarkdown: RenderMarkdown | null = null

export interface ContentOptions {
  /** Host-injected renderer; keeps Astro and Markdown packages out of this package. */
  renderMarkdown?: RenderMarkdown
}

/** The host app registers its platform (and Markdown renderer) here, once per process. */
export function configureContent(
  resolver: () => Promise<Platform> | Platform,
  options: ContentOptions = {},
): void {
  resolvePlatform = async () => resolver()
  renderMarkdown = options.renderMarkdown ?? null
}

/** Adds `rendered` to Markdown entries; a renderer failure keeps the rest of the page alive. */
export async function withRendered(entry: WaEntry): Promise<WaEntry> {
  if (
    !renderMarkdown ||
    (entry.data.contentFormat !== "markdown" && entry.data.contentFormat !== "mdx")
  )
    return entry
  if (typeof entry.data.content !== "string") return entry
  try {
    const rendered = await renderMarkdown(entry.data)
    return rendered ? { ...entry, rendered } : entry
  } catch (error) {
    console.error("Markdown rendering failed", error)
    return entry
  }
}

export async function contentPlatform(): Promise<Platform> {
  if (!resolvePlatform) throw new Error("@wa/content is not configured: call configureContent()")
  return resolvePlatform()
}
