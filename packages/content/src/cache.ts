// Tagged page cache on the platform Cache (docs/05 §8).
import type { HookEngine } from "@wa/core"
import type { Cache } from "@wa/platform"

/** Purges every tag a service signals; registered once on the shared hook engine. */
export function registerCachePurge(hooks: HookEngine, cache: Cache): void {
  hooks.register({
    id: "wa:cache",
    capabilities: [],
    hooks: {
      "cache:invalidate": async ({ tags }) => {
        for (const tag of tags) await cache.purgeTag(tag)
      },
    },
  })
}

interface CachedPage {
  status: number
  headers: [string, string][]
  body: string
}

export interface PageCacheRequest {
  cache: Cache
  request: Request
  /** Renders the page; `tags()` is read after rendering (the page sets them). */
  render: () => Promise<Response>
  tags: () => string[] | undefined
}

const SESSION_COOKIE = /(?:^|;\s*)(?:__Secure-)?wa\.session=/

/** Signed-in visitors and preview links bypass the cache. */
export function isCacheable(request: Request): boolean {
  const url = new URL(request.url)
  if (request.method !== "GET") return false
  if (url.pathname.startsWith("/wa-api") || url.pathname.startsWith("/wa-admin")) return false
  if (url.searchParams.has("_preview")) return false
  return !SESSION_COOKIE.test(request.headers.get("cookie") ?? "")
}

export const pageCacheKey = (url: URL) => `page:${url.pathname}${url.search}`

/** Serves a cached copy or renders, storing 200 responses under the page's tags. */
export async function withPageCache({ cache, request, render, tags }: PageCacheRequest) {
  if (!isCacheable(request)) return render()
  const key = pageCacheKey(new URL(request.url))
  const hit = await cache.get<CachedPage>(key)
  if (hit) {
    const headers = new Headers(hit.headers)
    headers.set("x-wa-cache", "hit")
    return new Response(hit.body, { status: hit.status, headers })
  }
  const response = await render()
  const pageTags = tags()
  if (response.status !== 200 || !pageTags?.length) return response
  const body = await response.text()
  const headers = [...response.headers.entries()].filter(([name]) => name !== "set-cookie")
  await cache.put<CachedPage>(key, { status: 200, headers, body }, { tags: pageTags })
  const fresh = new Headers(response.headers)
  fresh.set("x-wa-cache", "miss")
  fresh.set("cache-tag", pageTags.join(","))
  return new Response(body, { status: 200, headers: fresh })
}
