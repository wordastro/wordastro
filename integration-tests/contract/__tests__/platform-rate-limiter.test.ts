import { afterAll, describe, expect, it } from "vitest"
import { loadContractApps, skipLabel, use } from "../harness.ts"

const apps = await loadContractApps()

for (const app of apps) {
  const suite = app.platform ? describe : describe.skip
  suite(`RateLimiter [${app.name}]${skipLabel(app)}`, () => {
    afterAll(() => app.dispose())

    it("sabit pencerede limiti uygular", async () => {
      const { rateLimiter } = use(app)
      const options = { limit: 2, windowMs: 60_000 }
      const first = await rateLimiter.limit("contract-rate", options)
      const second = await rateLimiter.limit("contract-rate", options)
      const third = await rateLimiter.limit("contract-rate", options)
      expect(first).toMatchObject({ success: true, remaining: 1 })
      expect(second).toMatchObject({ success: true, remaining: 0 })
      expect(third.success).toBe(false)
      expect(third.resetAt.getTime()).toBeGreaterThan(Date.now())
    })
  })
}
