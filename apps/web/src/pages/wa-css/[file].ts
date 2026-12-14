import { getPublishedEntry } from "@wa/content"
import type { APIRoute } from "astro"
import { withDesignStylesheet } from "@/lib/site-design"
import { stylesheetResponse } from "@/lib/style"
import { getWa } from "@/lib/wa"

export const prerender = false

/** Delta stylesheets of site pages (docs/08 §2.3), immutable under their content hash. */
export const GET: APIRoute = async ({ params }) => {
  const { platform } = await getWa()
  const cache = platform.features.cache ? platform.cache : null
  return stylesheetResponse(params.file ?? "", cache, withDesignStylesheet(getPublishedEntry))
}
