import { defineMiddleware } from "astro:middleware"
import { withPageCache } from "@wa/content"
import { serveComponentAsset } from "@wa/core"
import { getWa } from "@/lib/wa"

/** Tagged page cache on the platform Cache (docs/05 §8); pages set `locals.waCacheTags`. */
export const onRequest = defineMiddleware(async (context, next) => {
  if (context.isPrerendered) return next()
  const { platform } = await getWa()
  if (context.url.pathname.startsWith("/_wa/c/")) {
    if (context.request.method !== "GET" && context.request.method !== "HEAD") {
      return new Response("Method not allowed", { status: 405 })
    }
    let file: string
    try {
      file = decodeURIComponent(context.url.pathname.slice("/_wa/c/".length))
    } catch {
      return new Response("Not found", { status: 404 })
    }
    return serveComponentAsset(platform, file)
  }
  if (!platform.features.cache) return next()
  return withPageCache({
    cache: platform.cache,
    request: context.request,
    render: () => next(),
    tags: () => context.locals.waCacheTags,
  })
})
