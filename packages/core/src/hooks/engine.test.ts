import { describe, expect, it } from "vitest"
import { HookEngine, HookError } from "./engine.ts"

const silent = { warn() {}, error() {} }
const caps = ["content:read", "content:write"]

describe("HookEngine", () => {
  it("aborts a before-hook that exceeds its timeout with HOOK_TIMEOUT", async () => {
    const hooks = new HookEngine(silent)
    hooks.register({
      id: "slow",
      capabilities: caps,
      hooks: { "content:beforeSave": { timeout: 10, handler: () => new Promise(() => {}) } },
    })
    const event = { content: {}, collection: "posts", isNew: true, id: null }
    const error = await hooks.run("content:beforeSave", event).catch((reason) => reason)
    expect(error).toBeInstanceOf(HookError)
    expect((error as HookError).code).toBe("HOOK_TIMEOUT")
  })

  it("keeps going after a failing handler when the policy is continue", async () => {
    const hooks = new HookEngine(silent)
    const seen: string[] = []
    hooks.register({
      id: "a",
      capabilities: caps,
      hooks: {
        "content:beforeDelete": () => {
          throw new Error("boom")
        },
      },
    })
    hooks.register({
      id: "b",
      capabilities: caps,
      hooks: { "content:beforeDelete": () => void seen.push("b") },
    })
    const event = { id: "1", collection: "posts", permanent: false as const }
    await hooks.run("content:beforeDelete", event, { errorPolicy: "continue" })
    expect(seen).toEqual(["b"])
  })
})
