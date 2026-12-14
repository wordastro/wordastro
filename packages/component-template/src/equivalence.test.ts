// The same `.astro` file rendered by Astro itself and by `renderTemplate` gives the same HTML
// (docs/21 §10.1: "both paths give the same output").
import { mkdirSync, rmSync, writeFileSync } from "node:fs"
import { transform } from "@astrojs/compiler-rs"
import { experimental_AstroContainer } from "astro/container"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { renderTemplate } from "./render.ts"
import { compileOk, fixture, fixtureResolver, normalize } from "./test-helpers.ts"

const FIXTURES = ["Badge", "Card", "Price"]
// Compiled Astro modules need `astro` resolvable, so they go under this package's node_modules.
const OUT = new URL("../node_modules/.cache/component-template-equivalence/", import.meta.url)

const CASES: [string, Record<string, unknown>, Record<string, string>][] = [
  ["Badge", {}, { default: "New" }],
  ["Badge", { tone: "accent" }, { default: "<b>Hot</b>" }],
  ["Card", { heading: "Hello" }, {}],
  [
    "Card",
    {
      heading: "Tags",
      body: "Text & <more>",
      tags: [
        { label: "One", url: "/one" },
        { label: "Two", url: "https://example.com/?a=1&b=2" },
      ],
    },
    { aside: "<i>Side</i>" },
  ],
  ["Price", { title: "Basic", price: 9 }, {}],
  [
    "Price",
    { title: "Pro", price: 29, currency: "EUR", features: ["A", "B"], highlighted: true },
    { default: "<em>Best</em>", footer: "<b>Buy</b>" },
  ],
]

describe("equivalence with Astro's renderer", () => {
  let container: experimental_AstroContainer
  const components = new Map<string, unknown>()

  beforeAll(async () => {
    mkdirSync(OUT, { recursive: true })
    for (const name of FIXTURES) {
      const { code } = transform(fixture(name), {
        filename: `/fixtures/${name}.astro`,
        internalURL: "astro/compiler-runtime",
        resultScopedSlot: true,
        resolvePath: (specifier) => specifier,
      })
      // `.ts` so Vite strips the frontmatter types; sibling imports point at the compiled files.
      writeFileSync(new URL(`${name}.ts`, OUT), code.replace(/\.astro(["'])/g, ".ts$1"))
    }
    for (const name of FIXTURES) {
      components.set(
        name,
        (await import(/* @vite-ignore */ new URL(`${name}.ts`, OUT).href)).default,
      )
    }
    container = await experimental_AstroContainer.create()
  })

  afterAll(() => rmSync(OUT, { recursive: true, force: true }))

  it.each(CASES)("%s %j", async (name, props, slots) => {
    const component = components.get(name) as Parameters<typeof container.renderToString>[0]
    const astro = await container.renderToString(component, { props, slots })
    const ours = renderTemplate(compileOk(fixture(name)), props, slots, fixtureResolver)
    expect(normalize(ours)).toBe(normalize(astro))
  })
})
