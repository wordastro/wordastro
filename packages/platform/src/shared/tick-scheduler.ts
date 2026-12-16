import { Cron } from "croner"
import type { ScheduledJob, Scheduler } from "../types/scheduler.ts"

interface JobState {
  job: ScheduledJob
  cron: Cron
  nextAt: Date | null
}

/**
 * Cron scheduler whose clock is supplied from outside (`tick`).
 * The host calls `tick(new Date())` in its own loop; tests drive a specific instant.
 */
export function createTickScheduler(): Scheduler {
  const jobs = new Map<string, JobState>()

  return {
    add(job: ScheduledJob): void {
      if (jobs.has(job.name)) this.remove(job.name)
      const cron = new Cron(job.cron, { paused: true, timezone: job.timezone })
      jobs.set(job.name, { job, cron, nextAt: null })
    },

    remove(name: string): void {
      const state = jobs.get(name)
      if (!state) return
      state.cron.stop()
      jobs.delete(name)
    },

    async tick(now: Date): Promise<string[]> {
      const executed: string[] = []
      for (const [name, state] of jobs) {
        if (!state.nextAt) {
          state.nextAt = state.cron.nextRun(new Date(now.getTime() - 60_000))
        }
        while (state.nextAt && state.nextAt.getTime() <= now.getTime()) {
          const previous = state.nextAt
          state.nextAt = state.cron.nextRun(previous)
          await state.job.handler()
          executed.push(name)
          if (!state.nextAt || state.nextAt.getTime() <= previous.getTime()) break
        }
      }
      return executed
    },

    stop(): void {
      for (const state of jobs.values()) state.cron.stop()
      jobs.clear()
    },
  }
}
