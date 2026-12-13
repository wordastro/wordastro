import { afterAll, describe, expect, it } from "vitest"
import { loadContractApps, skipLabel, use } from "../harness.ts"

const apps = await loadContractApps()
const png = Uint8Array.from([
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0,
  0, 31, 21, 196, 137, 0, 0, 0, 10, 73, 68, 65, 84, 120, 156, 99, 0, 1, 0, 0, 5, 0, 1, 13, 10, 45,
  180, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
])

for (const app of apps) {
  const suite = app.platform ? describe : describe.skip
  suite(`ImageTransformer [${app.name}]${skipLabel(app)}`, () => {
    afterAll(() => app.dispose())

    if (app.platform?.features.images) {
      it("transforms an image", async () => {
        const output = await use(app).images.transform(png, { width: 1, format: "webp" })
        expect(output.byteLength).toBeGreaterThan(0)
      })
      return
    }

    it("throws PlatformFeatureError when disabled", async () => {
      await expect(use(app).images.transform(png)).rejects.toMatchObject({
        name: "PlatformFeatureError",
        feature: "images",
      })
    })
  })
}
