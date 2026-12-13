import { afterAll, describe, expect, it } from "vitest"
import { loadContractApps, skipLabel, use } from "../harness.ts"

const apps = await loadContractApps()

for (const app of apps) {
  const suite = app.platform ? describe : describe.skip
  suite(`ClientIp [${app.name}]${skipLabel(app)}`, () => {
    afterAll(() => app.dispose())

    it("reads the client IP from a trusted header", async () => {
      const { clientIp } = use(app)
      const headers = new Headers({ "cf-connecting-ip": "203.0.113.9" })
      expect(clientIp.from(headers)).toBe("203.0.113.9")
      expect(clientIp.from(new Headers())).toBeNull()
    })
  })
}
