import { afterAll, describe, expect, it } from "vitest"
import { loadContractApps, skipLabel, use } from "../harness.ts"

const apps = await loadContractApps()

for (const app of apps) {
  const suite = app.platform ? describe : describe.skip
  suite(`Scheduler [${app.name}]${skipLabel(app)}`, () => {
    afterAll(() => app.dispose())

    it("vadesi gelen cron işini tick ile çalıştırır", async () => {
      const { scheduler } = use(app)
      let runs = 0
      const handler = (): void => {
        runs += 1
      }
      scheduler.add({ name: "contract-tick", cron: "* * * * *", handler })
      try {
        const executed = await scheduler.tick(new Date(Date.now() + 120_000))
        expect(executed).toContain("contract-tick")
        expect(runs).toBeGreaterThanOrEqual(1)
      } finally {
        scheduler.remove("contract-tick")
      }
    })
  })
}
