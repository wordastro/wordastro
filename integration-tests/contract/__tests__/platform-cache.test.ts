import { afterAll, describe, expect, it } from "vitest"
import { loadContractApps, skipLabel, use } from "../harness.ts"

const apps = await loadContractApps()

for (const app of apps) {
  const suite = app.platform ? describe : describe.skip
  suite(`Cache [${app.name}]${skipLabel(app)}`, () => {
    afterAll(() => app.dispose())

    it("yazar, okur ve siler", async () => {
      const { cache } = use(app)
      await cache.put("contract:key", { n: 1 })
      expect(await cache.get("contract:key")).toEqual({ n: 1 })
      await cache.delete("contract:key")
      expect(await cache.get("contract:key")).toBeNull()
    })

    it("TTL sonunda değeri düşürür", async () => {
      const { cache } = use(app)
      await cache.put("contract:ttl", "short", { ttlMs: 1000 })
      expect(await cache.get("contract:ttl")).toBe("short")
      await new Promise((resolve) => setTimeout(resolve, 1100))
      expect(await cache.get("contract:ttl")).toBeNull()
    })

    it("etikete bağlı anahtarları temizler", async () => {
      const { cache } = use(app)
      await cache.put("contract:t1", 1, { tags: ["contract"] })
      await cache.put("contract:t2", 2, { tags: ["contract"] })
      expect(await cache.purgeTag("contract")).toBe(2)
      expect(await cache.get("contract:t1")).toBeNull()
    })
  })
}
