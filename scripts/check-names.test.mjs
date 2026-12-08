import { describe, expect, it } from "vitest"
import { isExempt, parseBlocklist, scanText } from "./check-names.mjs"

describe("parseBlocklist", () => {
  it("lowercases words and drops comments and blanks", () => {
    expect(parseBlocklist("Brand\n\n# comment\n OTHER \n")).toEqual(["brand", "other"])
  })
})

describe("isExempt", () => {
  it("skips docs, local state, node_modules, the lockfile and third-party skills", () => {
    for (const path of [
      "docs/x.md",
      ".orkestra/x.json",
      "node_modules/x.js",
      "bun.lock",
      ".claude/skills/cloudflare/x/SKILL.md",
    ]) {
      expect(isExempt(path), path).toBe(true)
    }
    expect(isExempt(".claude/skills/tests/wordastro-testing/SKILL.md")).toBe(false)
    expect(isExempt("apps/web/src/pages/index.astro")).toBe(false)
  })
})

describe("scanText", () => {
  it("passes clean content", () => {
    expect(scanText("src/app.ts", "const value = 1", ["brand"])).toEqual([])
  })

  it("reports the line of a match, case-insensitively", () => {
    const hits = scanText("src/app.ts", "const a = 1\n// BRAND here", ["brand"])
    expect(hits).toEqual([{ line: 2, word: "brand" }])
  })

  it("reports a forbidden file name", () => {
    const hits = scanText("assets/brand-logo.svg", "svg", ["brand"])
    expect(hits).toEqual([{ line: 1, word: "brand", field: "dosya adı" }])
  })
})
