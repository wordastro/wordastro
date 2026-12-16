import type { APIRoute } from "astro"
import { getWa } from "@/lib/wa"

export const prerender = false

type ExecutionCtx = Parameters<Awaited<ReturnType<typeof getWa>>["app"]["fetch"]>[2]

export const ALL: APIRoute = async (ctx) => {
  const { app } = await getWa()
  const cfContext = (ctx.locals as { cfContext?: ExecutionCtx }).cfContext
  return cfContext ? app.fetch(ctx.request, undefined, cfContext) : app.fetch(ctx.request)
}
