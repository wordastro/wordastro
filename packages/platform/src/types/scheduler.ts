export interface ScheduledJob {
  name: string
  /** Standard five-field cron expression. */
  cron: string
  handler: () => Promise<void> | void
  timezone?: string
}

export interface Scheduler {
  add(job: ScheduledJob): void
  remove(name: string): void
  /** Runs jobs due by `now`; returns the executed names. */
  tick(now: Date): Promise<string[]>
  stop(): void
}
