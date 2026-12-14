import { describe, expect, it } from "vitest"
import { MALICIOUS } from "../test/malicious"
import { collectCandidates, compileStyle, toClasses } from "./compile"
import { RULES } from "./rules"

describe("toClasses", () => {
  it("compiles tokens, free values and variants (docs/08 §3 example)", () => {
    const style = {
      spacing: { padding: { x: { base: "4", md: "[3vw]" } } },
      color: { text: { base: "contrast", hover: "#1e40af", dark: "surface" } },
    }
    expect(toClasses(style)).toBe(
      "px-4 md:px-[3vw] text-contrast hover:text-[#1e40af] dark:text-surface",
    )
  })

  it("compiles responsive maps into mobile-first classes (docs/07 Responsive)", () => {
    expect(
      toClasses({
        spacing: { padding: { all: { base: "4", md: "8", lg: "12" } } },
        color: { text: { base: "contrast", md: "accent-1", lg: "accent-2" } },
      }),
    ).toBe("p-4 md:p-8 lg:p-12 text-contrast md:text-accent-1 lg:text-accent-2")
  })

  it("uses logical utilities for sides", () => {
    const style = {
      spacing: { padding: { left: "4", right: "2" }, margin: { left: "-4", right: "auto" } },
      border: { width: { left: "2" }, radius: { topLeft: "lg", bottomRight: "4px" } },
    }
    expect(toClasses(style)).toBe(
      "ps-4 pe-2 -ms-4 me-auto border-s-2 rounded-ss-lg rounded-ee-[4px]",
    )
  })

  it("adds type hints and underscores where Tailwind needs them", () => {
    expect(toClasses({ typography: { fontSize: "clamp(1rem, 2.5vw, 2rem)" } })).toBe(
      "text-[length:clamp(1rem,_2.5vw,_2rem)]",
    )
    expect(toClasses({ shadow: "0 1px 2px #000" })).toBe("shadow-[0_1px_2px_#000]")
    expect(toClasses({ background: { image: "/_wa/media/a.webp", size: "cover" } })).toBe(
      "bg-[url(/_wa/media/a.webp)] bg-cover",
    )
  })

  it("nests variants and maps the bare token", () => {
    expect(
      toClasses({ color: { link: { md: { hover: "accent-2" } } }, border: { width: "1" } }),
    ).toBe("md:hover:[&_a]:text-accent-2 border")
  })

  it("keeps a colour token and a font size apart", () => {
    expect(toClasses({ color: { text: "surface" }, typography: { fontSize: "base" } })).toBe(
      "text-surface text-base",
    )
  })

  it("keeps the last value on conflicts", () => {
    expect(
      toClasses({ spacing: { padding: { all: "4", x: "2" } }, filter: { opacity: "50" } }),
    ).toBe("p-4 px-2 opacity-50")
    expect(toClasses({ spacing: { padding: { x: "2", all: "4" } } })).toBe("p-4")
  })

  it("reports and drops unknown paths, variants and invalid values", () => {
    const result = compileStyle({
      spacing: { padding: { all: "13px;color:red" } },
      typography: { fontFamily: "Comic Sans", fontWeight: { print: "bold" } },
      nope: "1",
    })
    expect(result.className).toBe("")
    expect(result.issues.map((i) => `${i.path}:${i.reason}`)).toEqual([
      "spacing.padding.all:invalid-value",
      "typography.fontFamily:invalid-value",
      "typography.fontWeight.print:unknown-variant",
      "nope:unknown-path",
    ])
  })

  it("lets no malicious input through any rule", () => {
    for (const path of Object.keys(RULES)) {
      for (const value of MALICIOUS) {
        const leaf = path.split(".").reduceRight<unknown>((inner, key) => ({ [key]: inner }), value)
        expect(toClasses(leaf as never), `${path}: ${value}`).toBe("")
      }
    }
  })
})

describe("collectCandidates", () => {
  it("gathers style and className classes from the whole tree, once each", () => {
    const blocks = [
      { style: { spacing: { padding: { all: "13px" } } }, className: "md:p-4 text-accent-1" },
      {
        style: { color: { text: "accent-1" } },
        children: [{ className: " md:p-4 " }, { style: { nope: "1" } }],
      },
      {},
    ]
    expect(collectCandidates(blocks)).toEqual(["md:p-4", "p-[13px]", "text-accent-1"])
    expect(collectCandidates([])).toEqual([])
  })
})
