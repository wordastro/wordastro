// Admin compile endpoint for the component code editor (docs/21 §10.2): runs the same restricted
// Astro compiler as `wa component push` on the server and returns the validated template document.
// Dynamic import with @vite-ignore keeps the native compiler out of the Workers bundle; Node and
// local development use it, while the browser compiler path can replace it later.

import { ADMIN_ACCESS_CAPABILITY, resolveSession } from "@wa/core"
import type { APIRoute } from "astro"
import { getWa } from "@/lib/wa"

export const prerender = false

const envelope = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  })

export const POST: APIRoute = async ({ request }) => {
  const { auth } = await getWa()
  const state = await resolveSession(auth, request.headers)
  if (
    !state ||
    !state.capabilities.has(ADMIN_ACCESS_CAPABILITY) ||
    !state.capabilities.has("components:push")
  ) {
    return envelope(
      { success: false, error: { code: "UNAUTHENTICATED", message: "Sign in required" } },
      401,
    )
  }
  if (request.headers.get("x-wa-request") !== "1") {
    return envelope(
      { success: false, error: { code: "CSRF_REJECTED", message: "Missing X-WA-Request header" } },
      403,
    )
  }
  const origin = request.headers.get("origin")
  const expected = new URL(auth.siteUrl ?? request.url).origin
  if (origin && origin !== expected) {
    return envelope(
      {
        success: false,
        error: { code: "CSRF_REJECTED", message: "Cross-origin request rejected" },
      },
      403,
    )
  }
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return envelope(
      { success: false, error: { code: "INVALID_JSON", message: "Invalid request" } },
      400,
    )
  }
  const source = (body as { source?: unknown } | null)?.source
  if (typeof source !== "string" || source.length === 0 || source.length > 256_000) {
    return envelope(
      { success: false, error: { code: "VALIDATION_ERROR", message: "Source is required" } },
      422,
    )
  }
  try {
    const specifier = "@wa/component-template/compile"
    const { compileTemplate } = (await import(
      /* @vite-ignore */ specifier
    )) as typeof import("@wa/component-template/compile")
    const result = compileTemplate(source)
    if (result.ok) return envelope({ success: true, data: { document: result.doc } })
    return envelope(
      {
        success: false,
        error: {
          code: "COMPILE_ERROR",
          message: result.needsDeploy
            ? "This component needs a deploy (D) and is outside the template subset."
            : "The component source is invalid.",
          needsDeploy: result.needsDeploy,
          errors: result.errors,
        },
      },
      422,
    )
  } catch (error) {
    return envelope(
      {
        success: false,
        error: {
          code: "COMPILER_UNAVAILABLE",
          message: `The component compiler is not available in this runtime: ${String((error as Error)?.message ?? error)}`,
        },
      },
      503,
    )
  }
}
