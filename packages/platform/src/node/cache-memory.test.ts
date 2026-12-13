import { describe, expect, it } from "vitest"
import { createMemoryCache } from "./cache-memory.ts"

describe("memory cache (LRU)", () => {
  it("evicts the least recently used entry at capacity", async () => {
    const cache = createMemoryCache({ maxEntries: 2 })
    await cache.put("a", 1)
    await cache.put("b", 2)
    expect(await cache.get("a")).toBe(1)
    await cache.put("c", 3)
    expect(await cache.get("b")).toBeNull()
    expect(await cache.get("a")).toBe(1)
    expect(await cache.get("c")).toBe(3)
  })

  it("deletes the value after its TTL", async () => {
    let current = 1000
    const cache = createMemoryCache({ now: () => current })
    await cache.put("a", 1, { ttlMs: 50 })
    expect(await cache.get("a")).toBe(1)
    current += 51
    expect(await cache.get("a")).toBeNull()
  })

  it("purges keys bound to a tag", async () => {
    const cache = createMemoryCache()
    await cache.put("a", 1, { tags: ["posts"] })
    await cache.put("b", 2, { tags: ["posts", "media"] })
    await cache.put("c", 3, { tags: ["media"] })
    expect(await cache.purgeTag("posts")).toBe(2)
    expect(await cache.get("a")).toBeNull()
    expect(await cache.get("b")).toBeNull()
    expect(await cache.get("c")).toBe(3)
  })
})
