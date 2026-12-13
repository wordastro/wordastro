import type { APIRoute } from "astro"
import { getWa } from "@/lib/wa"

export const prerender = false

export const ALL: APIRoute = async (ctx) => (await getWa()).app.fetch(ctx.request)
