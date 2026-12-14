import { describe, expect, it } from "vitest"
import { MALICIOUS } from "../test/malicious"
import { type FreeKind, isSafeValue } from "./validate"

const KINDS: FreeKind[] = [
  ...["length", "color", "gradient", "shadow", "position", "ratio", "url", "weight", "int"],
  ...["percent", "any"],
] as FreeKind[]

describe("isSafeValue", () => {
  it.each([
    ["13px", "length"],
    ["-1.5rem", "length"],
    ["clamp(1rem,2.5vw,2rem)", "length"],
    ["calc(100% - 2 * var(--spacing))", "length"],
    ["repeat(3, minmax(0, 1fr))", "length"],
    ["#ff0", "color"],
    ["#1e40afcc", "color"],
    ["oklch(0.7 0.1 200 / 0.5)", "color"],
    ["color-mix(in oklch, var(--color-accent-1) 40%, transparent)", "color"],
    ["currentColor", "color"],
    ["linear-gradient(90deg, #fff 0%, var(--color-accent-1) 100%)", "gradient"],
    ["radial-gradient(circle at center, #f00, #00f)", "gradient"],
    ["inset 0 1px 2px rgb(0 0 0 / 0.2), 0 4px 8px #0003", "shadow"],
    ["30% 60%", "position"],
    ["21/9", "ratio"],
    ["700", "weight"],
    ["-10", "int"],
    ["37.5%", "percent"],
    ["/_wa/media/2026/12/a_b.webp", "url"],
    ["multiply", "any"],
  ] as [string, FreeKind][])("accepts %s as %s", (value, kind) => {
    expect(isSafeValue(value, kind)).toBe(true)
  })

  it.each([
    ["13px;color:red", "length"],
    ["13", "weight"],
    ["#ff", "color"],
    ["red", "length"],
    ["10em", "color"],
    ["var(--tw-shadow)", "length"],
    ["var(--color-accent-1,red)", "color"],
    ["calc(min(max(clamp(calc(1px)))))", "length"],
    ["x".repeat(121), "any"],
    ["", "length"],
    ["/_wa/media/../secret", "url"],
    ["https://cdn.example.com/a.webp", "url"],
    ["/elsewhere/a.webp", "url"],
  ] as [string, FreeKind][])("rejects %s as %s", (value, kind) => {
    expect(isSafeValue(value, kind)).toBe(false)
  })

  it("allows a configured CDN origin for media URLs", () => {
    const options = { mediaOrigins: ["https://cdn.example.com"] }
    expect(isSafeValue("https://cdn.example.com/2026/a.webp", "url", options)).toBe(true)
    expect(isSafeValue("https://cdn.example.com.evil.io/a.webp", "url", options)).toBe(false)
  })

  it("rejects every malicious input for every kind", () => {
    for (const value of MALICIOUS) {
      for (const kind of KINDS) expect(isSafeValue(value, kind), `${kind}: ${value}`).toBe(false)
    }
  })
})
