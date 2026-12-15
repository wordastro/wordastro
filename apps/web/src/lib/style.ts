// Runtime delta CSS for site pages (docs/08 §2.3): the classes an entry's blocks use are compiled
// with Tailwind and served as one immutable stylesheet under `/wa-css/<entryId>.<hash>.css`.
// The URL is self-sufficient: on a cache miss the endpoint recompiles from the published entry.
import { type BlockNode, createCoreRegistry, fromMarkdown, validateDocument } from "@wa/blocks"
import type { WaEntryData } from "@wa/content"
import type { Cache } from "@wa/platform"
import { collectCandidates } from "@wa/style"
import { compile, loadClassValidator, setStylesheetLoader } from "@wa/style/delta"
import themeCss from "tailwindcss/theme.css?raw"
import { markdownRegistry } from "./markdown-registry"

/** URL prefix of delta stylesheets (`pages/wa-css/[file].ts`). */
export const DELTA_CSS_PATH = "/wa-css/"
const CACHE_PREFIX = "style:delta:"
const FILE_NAME = /^([0-9A-Za-z_-]{1,64})\.([0-9a-f]{12})\.css$/
// Recent stylesheets of this process; the platform cache shares them across isolates.
const LOCAL_LIMIT = 64
const local = new Map<string, string>()

/** Loads the public version of an entry; null when it is missing or not public. */
export type PublishedEntryLoader = (id: string) => Promise<{ data: WaEntryData } | null>

/**
 * Serves Tailwind's stylesheet from the bundle, so neither the delta compiler nor the save-time
 * class check needs node:fs (Workers) or the package on disk.
 */
export function useBundledStylesheets(): void {
  // Vitest stubs CSS imports to ""; the default node loader still works there.
  if (!themeCss) return
  setStylesheetLoader(async (id, base) => {
    if (id !== "tailwindcss/theme.css") throw new Error(`Unexpected stylesheet import: ${id}`)
    return { path: id, base, content: themeCss }
  })
}

/**
 * The validated block tree of a block-format entry. Markdown renders through Astro's pipeline
 * (`render(entry)`), not through `Blocks.astro`, so it returns no block tree.
 */
export async function siteBlocks(
  data: Pick<WaEntryData, "content" | "contentFormat">,
): Promise<BlockNode[]> {
  const { content, contentFormat } = data
  if (contentFormat !== "blocks" || !Array.isArray(content)) return []
  const isValidClass = await loadClassValidator()
  const checked = validateDocument(content, createCoreRegistry(), { isValidClass })
  return checked.ok ? checked.blocks : []
}

/**
 * Blocks whose classes the delta stylesheet needs. For Markdown this reads only the `:::wa`
 * payloads (docs/21 §9) so their classes still compile; Markdown itself is never converted for
 * rendering. An invalid payload is logged and ignored, like the renderer's skip.
 */
export async function entryStyleBlocks(
  data: Pick<WaEntryData, "content" | "contentFormat">,
): Promise<BlockNode[]> {
  if (
    (data.contentFormat !== "markdown" && data.contentFormat !== "mdx") ||
    typeof data.content !== "string"
  ) {
    return siteBlocks(data)
  }
  try {
    const isValidClass = await loadClassValidator()
    return fromMarkdown(data.content, await markdownRegistry(), { isValidClass })
  } catch (error) {
    console.error("Markdown style blocks failed to convert", error)
    return []
  }
}

async function compileBlocks(blocks: readonly BlockNode[]) {
  const candidates = collectCandidates(blocks)
  return candidates.length > 0 ? compile(candidates) : null
}

async function remember(hash: string, css: string, cache: Cache | null): Promise<void> {
  if (local.has(hash)) return
  if (local.size >= LOCAL_LIMIT) local.delete(local.keys().next().value ?? "")
  local.set(hash, css)
  await cache?.put(CACHE_PREFIX + hash, css)
}

/** Compiles the entry's block classes and returns the stylesheet URL, or null when it uses none. */
export async function entryStylesheet(
  entryId: string,
  blocks: readonly BlockNode[],
  cache: Cache | null,
): Promise<string | null> {
  // shortcut: every class is compiled, including ones the build CSS already has (same rules,
  // same layer, so harmless); compare against build candidates once the site-wide registry lands.
  let delta: Awaited<ReturnType<typeof compileBlocks>>
  try {
    delta = await compileBlocks(blocks)
  } catch (error) {
    // The page still renders; only free values (`p-[13px]`) miss their rules.
    console.error("Delta CSS compile failed", error)
    return null
  }
  if (!delta || !FILE_NAME.test(`${entryId}.${delta.hash}.css`)) return null
  await remember(delta.hash, delta.css, cache)
  return `${DELTA_CSS_PATH}${entryId}.${delta.hash}.css`
}

/**
 * Response for `/wa-css/<entryId>.<hash>.css`. On a cache miss the stylesheet is rebuilt from the
 * published entry and served only when its hash matches, so the URL cannot compile arbitrary
 * class sets and never reveals unpublished content.
 */
export async function stylesheetResponse(
  file: string,
  cache: Cache | null,
  loadEntry: PublishedEntryLoader,
): Promise<Response> {
  const [, entryId = "", hash = ""] = FILE_NAME.exec(file) ?? []
  let css = hash ? (local.get(hash) ?? (await cache?.get<string>(CACHE_PREFIX + hash))) : null
  if (!css && entryId) {
    const entry = await loadEntry(entryId)
    const delta = entry ? await compileBlocks(await entryStyleBlocks(entry.data)) : null
    if (delta?.hash === hash) {
      css = delta.css
      await remember(hash, css, cache)
    }
  }
  if (!css) return new Response("Not found", { status: 404 })
  return new Response(css, {
    headers: {
      "Content-Type": "text/css; charset=utf-8",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  })
}
