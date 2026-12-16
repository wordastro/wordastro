import { handle } from "@astrojs/cloudflare/handler"
import { registerProviderOutbox } from "@wa/core"
import { getWa } from "@/lib/wa"

interface ScheduledEventLike {
  cron: string
  scheduledTime: number
}

interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void
}

type FetchHandler = (
  request: Request,
  env: Record<string, unknown>,
  context: ExecutionContextLike,
) => Promise<Response>

const fetchHandler = handle as unknown as FetchHandler

export default {
  fetch: fetchHandler,
  async scheduled(event: ScheduledEventLike, _env: unknown, ctx: ExecutionContextLike) {
    const { platform } = await getWa()
    registerProviderOutbox(platform)
    ctx.waitUntil(platform.scheduler.tick(new Date(event.scheduledTime)))
  },
}
