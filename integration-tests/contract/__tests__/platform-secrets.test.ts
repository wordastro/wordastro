import { afterAll, describe, expect, it } from "vitest"
import { loadContractApps, skipLabel, use } from "../harness.ts"

const apps = await loadContractApps()

for (const app of apps) {
  const suite = app.platform ? describe : describe.skip
  suite(`Secrets [${app.name}]${skipLabel(app)}`, () => {
    afterAll(() => app.dispose())

    it("returns the key list and the active key", async () => {
      const { secrets } = use(app)
      const keys = await secrets.encryptionKeys()
      expect(keys.length).toBeGreaterThanOrEqual(2)
      expect(await secrets.activeEncryptionKey()).toBe(keys[0])
    })

    it("reads an environment value and errors when missing", async () => {
      const { secrets } = use(app)
      expect(await secrets.get("WA_TEST_SECRET")).toBe(
        app.name === "node" ? "node-secret" : "cf-secret",
      )
      await expect(secrets.require("WA_MISSING_SECRET")).rejects.toThrow()
    })
  })
}
