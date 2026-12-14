import Blocks from "@wa/blocks/Blocks.astro"
import { ADMIN_ACCESS_CAPABILITY, resolveSession } from "@wa/core"
import type { APIRoute } from "astro"
import { experimental_AstroContainer as AstroContainer } from "astro/container"
import { siteBlocks } from "@/lib/style"
import { getWa } from "@/lib/wa"

export const prerender = false

/**
 * Renders unsaved Markdown with the site's own pipeline (`siteBlocks` + `Blocks.astro`) for the
 * entry editor's Preview toggle. Admin-only; returns an HTML fragment.
 */
export const POST: APIRoute = async ({ request }) => {
  const { auth } = await getWa()
  const state = await resolveSession(auth, request.headers)
  if (!state || !state.capabilities.has(ADMIN_ACCESS_CAPABILITY)) {
    return new Response(null, { status: 401 })
  }
  let content: unknown
  try {
    content = ((await request.json()) as { content?: unknown }).content
  } catch {
    return new Response(null, { status: 400 })
  }
  if (typeof content !== "string") return new Response(null, { status: 400 })
  if (content.length > 1_000_000) return new Response(null, { status: 413 })
  // getWa() first installs the bundled Tailwind stylesheet loader siteBlocks/fromMarkdown check against.
  const blocks = await siteBlocks({ content, contentFormat: "markdown" })
  const container = await AstroContainer.create()
  const html = await container.renderToString(Blocks, { props: { blocks } })
  return new Response(html, {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  })
}
