import { afterAll, describe, expect, it } from "vitest"
import { loadContractApps, skipLabel, use } from "../harness.ts"

const apps = await loadContractApps()

for (const app of apps) {
  const suite = app.platform ? describe : describe.skip
  suite(`ObjectStorage [${app.name}]${skipLabel(app)}`, () => {
    afterAll(() => app.dispose())

    it("put/get/head/list/delete turunu tamamlar", async () => {
      const { storage } = use(app)
      const data = new TextEncoder().encode("merhaba medya")
      const meta = await storage.put("contract/a.txt", data, { contentType: "text/plain" })
      expect(meta.size).toBe(data.byteLength)

      const head = await storage.head("contract/a.txt")
      expect(head?.contentType).toBe("text/plain")

      const got = await storage.get("contract/a.txt")
      expect(got && new TextDecoder().decode(got.data)).toBe("merhaba medya")

      const listed = await storage.list("contract/")
      expect(listed.some((item) => item.key === "contract/a.txt")).toBe(true)

      await storage.delete("contract/a.txt")
      expect(await storage.head("contract/a.txt")).toBeNull()
    })

    it("produces a signed upload URL", async () => {
      const { storage } = use(app)
      const url = await storage.signedUploadUrl({ key: "contract/b.txt" })
      expect(url).toContain("/wa-api/media/upload/")
      expect(storage.publicUrl("contract/b.txt")).toContain("contract/b.txt")
    })
  })
}
