import { describe, expect, it } from "vitest"
import { MALICIOUS } from "../test/malicious"
import { toClasses } from "./compile"
import { clearDeltaCache, compile, loadClassValidator } from "./delta"
import { SPACING_TOKENS } from "./rules"

describe("delta compile", () => {
  it("builds CSS for token and free-value classes, cold start and 100 candidates timed", async () => {
    clearDeltaCache()
    let started = performance.now()
    const first = await compile(["p-[13px]"])
    const cold = performance.now() - started
    expect(first.css).toContain("padding: 13px")
    expect(first.hash).toMatch(/^[0-9a-f]{12}$/)

    const prefixes = ["p", "m", "gap", "pt", "pb"]
    const candidates = prefixes.flatMap((p) => SPACING_TOKENS.slice(0, 20).map((t) => `${p}-${t}`))
    expect(candidates).toHaveLength(100)
    started = performance.now()
    const hundred = await compile(candidates)
    const warm = performance.now() - started
    expect(hundred.css).toContain(".gap-4")
    // Timing is logged, not asserted (docs/08 §10 targets: cold < 50 ms, 100 candidates < 30 ms on Workers).
    console.info(`delta compile: cold ${cold.toFixed(1)} ms, 100 candidates ${warm.toFixed(1)} ms`)
  })

  it("serves the same hash from the cache and only the requested classes", async () => {
    const a = await compile(["mt-[7px]", "text-accent-2"])
    const b = await compile(["text-accent-2", "mt-[7px]", "mt-[7px]"])
    expect(b).toEqual(a)
    expect(a.css).toContain("margin-top: 7px")
    expect(a.css).not.toContain("padding: 13px")
  })

  it("compiles every class the style compiler emits", async () => {
    const classes = toClasses({
      typography: { fontSize: "clamp(1rem, 2.5vw, 2rem)" },
      color: { link: "accent-1", gradient: "linear-gradient(90deg, #fff, var(--color-accent-1))" },
      background: { position: "30% 60%" },
      spacing: { margin: { left: "-13px" } },
    }).split(" ")
    const { css } = await compile(classes)
    for (const expected of [
      "clamp(1rem, 2.5vw, 2rem)",
      "linear-gradient(",
      "30% 60%",
      "-13px",
      " a {",
    ]) {
      expect(css).toContain(expected)
    }
  })

  it("never lets a malicious candidate reach the CSS", async () => {
    const { css, rejected } = await compile(MALICIOUS)
    expect(rejected).toHaveLength(new Set(MALICIOUS).size)
    for (const bad of [
      "url(http",
      "expression",
      "javascript",
      "behavior",
      "binding",
      "@import",
      "evil",
    ]) {
      expect(css.toLowerCase()).not.toContain(bad)
    }
  })
})

describe("loadClassValidator", () => {
  it("falls back to the syntax check when the stylesheets cannot load", async () => {
    const fail = () => Promise.reject(new Error("no stylesheet"))
    const isValid = await loadClassValidator({ loadStylesheet: fail })
    // Runs first: the design system is cached per process once it loads.
    expect(isValid("my-class")).toBe(true)
    expect(isValid("[behavior:x]")).toBe(false)
  })

  it("keeps Tailwind classes and drops unknown or unsafe ones", async () => {
    const isValid = await loadClassValidator()
    expect(["p-[13px]", "text-accent-1", "md:hover:underline"].every(isValid)).toBe(true)
    expect(["text-accent1", "my-class", "[behavior:x]", "p-[13px] m-4"].some(isValid)).toBe(false)
  })
})
