import { afterAll, describe, expect, it } from "vitest"
import { loadContractApps, skipLabel, use } from "../harness.ts"

const apps = await loadContractApps()

for (const app of apps) {
  const suite = app.platform ? describe : describe.skip
  suite(`Realtime [${app.name}]${skipLabel(app)}`, () => {
    afterAll(() => app.dispose())

    it("is disabled for now: throws PlatformFeatureError", async () => {
      const { realtime } = use(app)
      await expect(realtime.join("doc", "client")).rejects.toMatchObject({
        name: "PlatformFeatureError",
        feature: "realtime",
      })
    })
  })
}
