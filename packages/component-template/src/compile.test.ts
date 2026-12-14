import { describe, expect, it } from "vitest"
import { renderTemplate } from "./render.ts"
import { compileOk, fixture, fixtureResolver, normalize } from "./test-helpers.ts"

describe("compileTemplate + renderTemplate: Price.astro", () => {
  const doc = compileOk(fixture("Price"))

  it("turns Props into field definitions with defaults and JSDoc", () => {
    expect(doc.props).toEqual([
      {
        name: "title",
        type: "string",
        required: true,
        label: "Title",
        description: "Plan name shown as the heading.",
      },
      { name: "price", type: "number", required: true },
      {
        name: "currency",
        type: "select",
        required: false,
        options: ["USD", "EUR"],
        default: "USD",
      },
      {
        name: "features",
        type: "repeater",
        required: false,
        fields: [{ name: "item", type: "string", required: true }],
        default: [],
      },
      { name: "highlighted", type: "boolean", required: false, default: false },
      { name: "cta", type: "link", required: false, hidden: true },
      { name: "href", type: "string", required: false, default: "/signup" },
    ])
    expect(doc.slots).toEqual(["default", "footer"])
  })

  it("renders defaults, the else branch and the fallback slot", () => {
    const html = normalize(renderTemplate(doc, { title: "Basic", price: 9 }, {}, fixtureResolver))
    expect(html).toBe(
      '<section class="price-card" data-currency="USD"><h3>Basic</h3><p class="amount">$9</p>' +
        '<p>No features listed</p><footer><a href="/signup">Choose Basic</a></footer></section>',
    )
  })

  it("renders the map, condition, nested component and given slots", () => {
    const props = {
      title: "Pro",
      price: 29,
      currency: "EUR",
      features: ["A", "B"],
      highlighted: true,
    }
    const slots = { default: "<em>Best</em>", footer: "<b>Buy</b>" }
    const html = normalize(renderTemplate(doc, props, slots, fixtureResolver))
    expect(html).toBe(
      '<section class="price-card highlighted" data-currency="EUR"><h3>Pro</h3>' +
        '<span class="badge badge-accent">Popular</span><p class="amount">EUR 29</p>' +
        '<ul><li data-index="0">A</li><li data-index="1">B</li></ul><em>Best</em>' +
        "<footer><b>Buy</b></footer></section>",
    )
  })

  it("renders an unknown nested component as empty", () => {
    const html = renderTemplate(
      doc,
      { title: "X", price: 1, highlighted: true },
      {},
      () => undefined,
    )
    expect(html).not.toContain("Popular")
    expect(renderTemplate(doc, { title: "X", price: 1, highlighted: true })).toContain("<h3>X</h3>")
  })

  it("records islands and scripts as asset refs", () => {
    const island = compileOk(`---
import Counter from "./Counter.svelte"
---
<div><Counter client:visible start={1} /><script>console.log(1)</script><script src="/a.js"></script></div>`)
    expect(island.assets).toEqual([
      { kind: "island", name: "site/Counter", specifier: "./Counter.svelte" },
      { kind: "script", code: "console.log(1)" },
      { kind: "script", src: "/a.js" },
    ])
    expect(renderTemplate(island, {})).toBe(
      '<div><wa-island component="site/Counter" client="visible" props="{&quot;start&quot;:1}"></wa-island></div>',
    )
  })

  it("prints the time per render", () => {
    const props = { title: "Pro", price: 29, features: ["A", "B", "C"], highlighted: true }
    const start = performance.now()
    for (let i = 0; i < 1000; i++) renderTemplate(doc, props, {}, fixtureResolver)
    console.log(`renderTemplate: ${((performance.now() - start) / 1000).toFixed(3)} ms per render`)
  })
})
