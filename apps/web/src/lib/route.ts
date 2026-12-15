import { type Resolved, resolveUrl } from "@wa/content/resolve"
import { DESIGN_CACHE_TAG, PATTERN_CACHE_TAG } from "@wa/core"
import type { AstroGlobal } from "astro"

type RedirectStatus = 301 | 302 | 303 | 307 | 308

/**
 * Resolves the request path (docs/05 §7): redirects become responses, misses
 * set the 404/410 status, rendered pages get their cache tags.
 */
export async function routeRequest(Astro: AstroGlobal): Promise<Response | Resolved> {
  const resolved = await resolveUrl(Astro.url, {
    referrer: Astro.request.headers.get("referer"),
    userAgent: Astro.request.headers.get("user-agent"),
  })
  if (resolved.kind === "redirect") {
    return Astro.redirect(resolved.location, resolved.status as RedirectStatus)
  }
  if (resolved.kind === "entry") {
    if (resolved.isPreview) return resolved
    const { canonical } = resolved
    if (!canonical.startsWith("/?") && canonical !== Astro.url.pathname) {
      return Astro.redirect(canonical, 301)
    }
    Astro.locals.waCacheTags = [
      ...resolved.entry.cacheHint.tags,
      "wa:options",
      "wa:menus",
      PATTERN_CACHE_TAG,
    ]
    return resolved
  }
  if (resolved.kind === "home") {
    Astro.locals.waCacheTags = [
      "wa:collection:posts",
      "wa:options",
      "wa:menus",
      DESIGN_CACHE_TAG,
      PATTERN_CACHE_TAG,
    ]
    return resolved
  }
  Astro.response.status = resolved.kind === "gone" ? resolved.status : 404
  return resolved
}
