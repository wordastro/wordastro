export interface ScheduledJob {
  name: string
  /** Standart 5 alanlı cron ifadesi. */
  cron: string
  handler: () => Promise<void> | void
  timezone?: string
}

export interface Scheduler {
  add(job: ScheduledJob): void
  remove(name: string): void
  /** `now` anına kadar vadesi gelen işleri çalıştırır; çalışan adları döner. */
  tick(now: Date): Promise<string[]>
  stop(): void
}
