import { describe, expect, it } from "vitest"
import { createMemoryRateLimiter } from "./rate-limiter-memory.ts"

describe("bellek hız sınırı", () => {
  it("pencere içinde limit sonrası reddeder", async () => {
    const limiter = createMemoryRateLimiter()
    const options = { limit: 2, windowMs: 60_000 }
    const first = await limiter.limit("ip", options)
    const second = await limiter.limit("ip", options)
    const third = await limiter.limit("ip", options)
    expect(first).toMatchObject({ success: true, remaining: 1 })
    expect(second).toMatchObject({ success: true, remaining: 0 })
    expect(third.success).toBe(false)
  })

  it("pencere sınırında sayacı sıfırlar", async () => {
    let current = 0
    const limiter = createMemoryRateLimiter({ now: () => current })
    const options = { limit: 1, windowMs: 1000 }
    expect((await limiter.limit("ip", options)).success).toBe(true)
    expect((await limiter.limit("ip", options)).success).toBe(false)
    current = 1000
    const next = await limiter.limit("ip", options)
    expect(next.success).toBe(true)
    expect(next.resetAt.getTime()).toBe(2000)
  })
})
