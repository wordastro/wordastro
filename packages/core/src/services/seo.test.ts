import { describe, expect, it } from "vitest"
import { applySeoTitle, seoOf, seoRobots, validateEntrySeo } from "./seo.ts"

describe("entry SEO metadata", () => {
  it("expands title variables and ignores malformed data", () => {
    expect(
      applySeoTitle("%title% %sep% %sitename%", {
        title: "Bread",
        siteName: "Ridge Bakery",
        separator: " · ",
      }),
    ).toBe("Bread · Ridge Bakery")
    expect(seoOf({ seo: { title: "Custom", noindex: true } })).toMatchObject({
      title: "Custom",
      noindex: true,
    })
    expect(seoOf({ seo: { title: 12 } })).toEqual({})
    expect(seoOf(null)).toEqual({})
  })

  it("validates canonical and social URLs and robots flags", () => {
    expect(validateEntrySeo({ canonical: "/about/" })).toBeNull()
    expect(validateEntrySeo({ canonical: "https://example.com/page" })).toBeNull()
    expect(validateEntrySeo({ canonical: "javascript:alert(1)" })).toContain("canonical")
    expect(validateEntrySeo("nope")).toBe("must be an object")
    expect(seoRobots({ noindex: true, nofollow: true })).toBe("noindex, nofollow")
    expect(seoRobots({ noindex: false })).toBeNull()
  })
})
