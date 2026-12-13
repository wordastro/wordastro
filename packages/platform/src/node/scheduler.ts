import { createTickScheduler } from "../shared/tick-scheduler.ts"
import type { Scheduler } from "../types/scheduler.ts"

/** Node profile: the host calls `tick(now)` (for example once a minute). */
export function createNodeScheduler(): Scheduler {
  return createTickScheduler()
}
