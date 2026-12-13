import { describe, expect, it } from "vitest"
import { isAllowed, TurkishMatches } from "../check-english.mjs"

describe("TurkishMatches", () => {
  it("passes English text", () => {
    expect(TurkishMatches("const value = 1\n// health check")).toEqual([])
  })

  it("reports each line with Turkish letters", () => {
    expect(TurkishMatches("ok\n// a\u00e7\u0131klama\nfine")).toEqual([2])
  })
})

describe("isAllowed", () => {
  it("matches allowlisted paths exactly", () => {
    expect(isAllowed("README.tr.md", ["README.tr.md"])).toBe(true)
    expect(isAllowed("README.md", ["README.tr.md"])).toBe(false)
  })
})
