import { createLazyApp } from "@wa/core"
import { describe, expect, it } from "vitest"

describe("createLazyApp", () => {
  it("caches a successful factory result", async () => {
    let calls = 0
    const getApp = createLazyApp(async () => {
      calls += 1
      return "app"
    })

    await expect(getApp()).resolves.toBe("app")
    await expect(getApp()).resolves.toBe("app")
    expect(calls).toBe(1)
  })

  it("retries after the factory rejects", async () => {
    let calls = 0
    const getApp = createLazyApp(async () => {
      calls += 1
      if (calls === 1) throw new Error("build failed")
      return "app"
    })

    await expect(getApp()).rejects.toThrow("build failed")
    await expect(getApp()).resolves.toBe("app")
    expect(calls).toBe(2)
  })
})
