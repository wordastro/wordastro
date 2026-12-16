import { describe, expect, it } from "vitest"
import { createTickScheduler } from "./tick-scheduler.ts"

describe("createTickScheduler", () => {
  it("runs a job added in the current minute once and again next minute", async () => {
    const scheduler = createTickScheduler()
    const minute = new Date("2026-01-01T12:00:00.000Z")
    let runs = 0
    scheduler.add({
      name: "every-minute",
      cron: "* * * * *",
      handler: () => {
        runs += 1
      },
    })

    expect(await scheduler.tick(minute)).toEqual(["every-minute"])
    expect(runs).toBe(1)

    expect(await scheduler.tick(minute)).toEqual([])
    expect(runs).toBe(1)

    expect(await scheduler.tick(new Date(minute.getTime() + 60_000))).toEqual(["every-minute"])
    expect(runs).toBe(2)
    scheduler.stop()
  })
})
