import { ADMIN_ACCESS_CAPABILITY, resolveSession } from "@wa/core"
import type { APIRoute } from "astro"
import { renderMarkdown } from "@/lib/markdown"
import { getWa } from "@/lib/wa"

export const prerender = false

/**
 * Renders unsaved Markdown with the site's own Astro Markdown pipeline for the entry editor's
 * Preview toggle. Admin-only; returns an HTML fragment.
 */
export const POST: APIRoute = async ({ request }) => {
  const { auth } = await getWa()
  const state = await resolveSession(auth, request.headers)
  if (!state || !state.capabilities.has(ADMIN_ACCESS_CAPABILITY)) {
    return new Response(null, { status: 401 })
  }
  let content: unknown
  let data: Record<string, unknown> = {}
  try {
    const body = (await request.json()) as { content?: unknown; data?: unknown }
    content = body.content
    if (body.data && typeof body.data === "object" && !Array.isArray(body.data)) {
      data = body.data as Record<string, unknown>
    }
  } catch {
    return new Response(null, { status: 400 })
  }
  if (typeof content !== "string") return new Response(null, { status: 400 })
  if (content.length > 1_000_000) return new Response(null, { status: 413 })
  // getWa() first installs the bundled Tailwind stylesheet loader the `:::wa` class check uses.
  const { html } = await renderMarkdown(content, data)
  const fragment = `<div class="prose dark:prose-invert prose-headings:font-heading max-w-none">${html}</div>`
  return new Response(fragment, {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  })
}
