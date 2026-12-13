import { serveMedia } from "@wa/core"
import type { APIRoute } from "astro"
import { getWa } from "@/lib/wa"

export const prerender = false

/** Public media files (docs/06 §4); only keys of library rows are served. */
export const GET: APIRoute = async ({ params }) =>
  serveMedia((await getWa()).platform, params.key ?? "")
