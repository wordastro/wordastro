import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"

const tokens = JSON.parse(readFileSync(new URL("./tokens.json", import.meta.url), "utf8"))
const css = readFileSync(new URL("./theme.css", import.meta.url), "utf8")

const sections = ["colors", "typography", "radius", "shadows", "breakpoints"] as const

describe("theme.css", () => {
  it("is generated from tokens.json", () => {
    expect(css.startsWith("/* GENERATED")).toBe(true)
  })

  it("defines every tokens.json token", () => {
    for (const section of sections) {
      for (const [name, token] of Object.entries(tokens[section])) {
        const value = (token as { value: string }).value
        expect(css, `${section}.${name}`).toContain(`--${name}: ${value};`)
        const lineHeight = (token as { lineHeight?: string }).lineHeight
        if (lineHeight)
          expect(css, `${section}.${name} line-height`).toContain(
            `--${name}--line-height: ${lineHeight};`,
          )
      }
    }
  })

  it("maps every colour to a Tailwind theme variable", () => {
    for (const name of Object.keys(tokens.colors)) {
      expect(css, name).toContain(`--color-${name}: var(--${name});`)
    }
  })

  it("maps table and flyout shadows to Tailwind theme variables", () => {
    for (const name of Object.keys(tokens.shadows)) {
      expect(css, name).toContain(`--${name}: var(--${name});`)
    }
  })

  it("binds radius sm, md and lg directly to --radius", () => {
    expect(css).toContain("--radius-sm: var(--radius);")
    expect(css).toContain("--radius-md: var(--radius);")
    expect(css).toContain("--radius-lg: var(--radius);")
  })
})
