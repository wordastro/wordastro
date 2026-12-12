import { createTickScheduler } from "../shared/tick-scheduler.ts"
import type { Scheduler } from "../types/scheduler.ts"

/** Node profili: host `tick(now)` çağırır (ör. dakikada bir). */
export function createNodeScheduler(): Scheduler {
  return createTickScheduler()
}
