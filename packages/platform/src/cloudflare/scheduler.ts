import { createTickScheduler } from "../shared/tick-scheduler.ts"
import type { ScheduledJob, Scheduler } from "../types/scheduler.ts"
import type { ScheduledEventLike } from "./bindings.ts"

export interface CloudflareScheduler {
  scheduler: Scheduler
  /** Called from the Cron Trigger `scheduled(event, env, ctx)` entrypoint. */
  runScheduled(event: ScheduledEventLike): Promise<string[]>
}

export function createCloudflareScheduler(jobs: ScheduledJob[] = []): CloudflareScheduler {
  const scheduler = createTickScheduler()
  for (const job of jobs) scheduler.add(job)
  return {
    scheduler,
    runScheduled(event: ScheduledEventLike): Promise<string[]> {
      return scheduler.tick(new Date(event.scheduledTime))
    },
  }
}
