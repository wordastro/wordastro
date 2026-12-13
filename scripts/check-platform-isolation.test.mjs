import { describe, expect, it } from "vitest"
import { scanSource } from "./check-platform-isolation.mjs"

describe("scanSource", () => {
  it("passes clean code", () => {
    expect(scanSource('import { x } from "./local.ts"\nconst env = { DB: 1 }')).toEqual([])
  })

  it("catches a cloudflare import", () => {
    expect(scanSource('import { env } from "cloudflare:workers"')).toEqual([
      { line: 1, rule: "cloudflare-import" },
    ])
  })

  it("catches a dynamic cloudflare import", () => {
    expect(scanSource('const mod = await import("cloudflare:workers")')).toEqual([
      { line: 1, rule: "cloudflare-import" },
    ])
  })

  it("catches env.DB access", () => {
    expect(scanSource("const db = env.DB")).toEqual([{ line: 1, rule: "env-db" }])
  })

  it("keeps the line number", () => {
    expect(scanSource("const a = 1\nconst db = env.DB\n")).toEqual([{ line: 2, rule: "env-db" }])
  })
})
