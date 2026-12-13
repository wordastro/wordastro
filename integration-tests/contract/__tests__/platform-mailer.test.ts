import { afterAll, describe, expect, it } from "vitest"
import { loadContractApps, skipLabel, use } from "../harness.ts"

const apps = await loadContractApps()
const message = { to: "test@example.test", subject: "contract", text: "body" }

for (const app of apps) {
  const suite = app.platform ? describe : describe.skip
  suite(`Mailer [${app.name}]${skipLabel(app)}`, () => {
    afterAll(() => app.dispose())

    if (app.platform?.features.mail) {
      it("exposes a send surface when SMTP is configured", () => {
        expect(typeof use(app).mailer.send).toBe("function")
      })
      return
    }

    it("throws PlatformFeatureError when mail is disabled", async () => {
      await expect(use(app).mailer.send(message)).rejects.toMatchObject({
        name: "PlatformFeatureError",
        feature: "mail",
      })
    })
  })
}
