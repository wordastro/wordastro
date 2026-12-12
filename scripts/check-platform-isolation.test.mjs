import { describe, expect, it } from "vitest"
import { scanSource } from "./check-platform-isolation.mjs"

describe("scanSource", () => {
  it("temiz kodu geçirir", () => {
    expect(scanSource('import { x } from "./local.ts"\nconst env = { DB: 1 }')).toEqual([])
  })

  it("cloudflare import'unu yakalar", () => {
    expect(scanSource('import { env } from "cloudflare:workers"')).toEqual([
      { line: 1, rule: "cloudflare-import" },
    ])
  })

  it("dinamik cloudflare import'unu yakalar", () => {
    expect(scanSource('const mod = await import("cloudflare:workers")')).toEqual([
      { line: 1, rule: "cloudflare-import" },
    ])
  })

  it("env.DB erişimini yakalar", () => {
    expect(scanSource("const db = env.DB")).toEqual([{ line: 1, rule: "env-db" }])
  })

  it("satır numarasını korur", () => {
    expect(scanSource("const a = 1\nconst db = env.DB\n")).toEqual([{ line: 2, rule: "env-db" }])
  })
})
