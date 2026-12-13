import { defineMiddleware } from "astro:middleware"
import { withPageCache } from "@wa/content"
import { getWa } from "@/lib/wa"

/** Tagged page cache on the platform Cache (docs/05 §8); pages set `locals.waCacheTags`. */
export const onRequest = defineMiddleware(async (context, next) => {
  if (context.isPrerendered) return next()
  const { platform } = await getWa()
  if (!platform.features.cache) return next()
  return withPageCache({
    cache: platform.cache,
    request: context.request,
    render: () => next(),
    tags: () => context.locals.waCacheTags,
  })
})
