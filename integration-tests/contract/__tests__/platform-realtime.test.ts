import { afterAll, describe, expect, it } from "vitest"
import { loadContractApps, skipLabel, use } from "../harness.ts"

const apps = await loadContractApps()

for (const app of apps) {
  const suite = app.platform ? describe : describe.skip
  suite(`Realtime [${app.name}]${skipLabel(app)}`, () => {
    afterAll(() => app.dispose())

    it("şimdilik kapalı: PlatformFeatureError fırlatır", async () => {
      const { realtime } = use(app)
      await expect(realtime.join("doc", "client")).rejects.toMatchObject({
        name: "PlatformFeatureError",
        feature: "realtime",
      })
    })
  })
}
