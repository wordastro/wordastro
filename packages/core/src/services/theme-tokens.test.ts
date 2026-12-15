import { describe, expect, it } from "vitest"
import { themeTokensCss, themeTokensSchema } from "./theme-tokens.ts"

describe("runtime theme tokens", () => {
  it("emits validated CSS variables and empty output for nothing stored", () => {
    const css = themeTokensCss({
      surface: "#faf7f0",
      primary: "oklch(0.55 0.2 260)",
      accent1: "rgb(12, 34, 56)",
      fontHeading: "Spectral, serif",
      radius: "0.75rem",
    })
    expect(css).toContain("--color-surface: #faf7f0;")
    expect(css).toContain("--primary: oklch(0.55 0.2 260);")
    expect(css).toContain("--color-accent-1: rgb(12, 34, 56);")
    expect(css).toContain("--wa-font-heading: Spectral, serif;")
    expect(css).toContain("--radius-wa: 0.75rem;")
    expect(themeTokensCss({})).toBe("")
    expect(themeTokensCss(null)).toBe("")
  })

  it("rejects injection attempts and unknown keys", () => {
    expect(themeTokensCss({ surface: "red;}</style><script>" })).toBe("")
    expect(themeTokensCss({ fontHeading: "</style><script>alert(1)</script>" })).toBe("")
    expect(themeTokensSchema.safeParse({ surface: "url(javascript:alert(1))" }).success).toBe(false)
    expect(themeTokensSchema.safeParse({ unknown: "#fff" }).success).toBe(false)
    expect(themeTokensSchema.safeParse({ radius: "0.5rem" }).success).toBe(true)
  })
})
