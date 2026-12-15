import type { ActiveComponent } from "@wa/core"
import { describe, expect, it } from "vitest"
import { createTemplateComponentRenderer } from "./template-components"

const component = (
  name: string,
  body: unknown[],
  assets: ActiveComponent["assets"] = [],
): ActiveComponent => ({
  name,
  label: name.split("/").at(-1) ?? name,
  description: null,
  version: 1,
  hash: "abc123abc123",
  assets,
  hasSource: false,
  document: {
    version: 1,
    props: [{ name: "title", type: "string", required: true }],
    bindings: [{ prop: "title", local: "title" }],
    slots: ["footer"],
    assets: [],
    body: body as ActiveComponent["document"]["body"],
  },
})

describe("template component renderer", () => {
  it("renders props, slots, nested components and asset tags", () => {
    const badge = component("site/Badge", [{ t: "text", v: "Badge" }])
    const card = component(
      "site/Card",
      [
        {
          t: "el",
          tag: "article",
          attrs: [],
          children: [{ t: "expr", e: { t: "var", name: "title" } }],
        },
        { t: "slot", name: "footer", fallback: [] },
        { t: "comp", name: "site/Badge", attrs: [], children: [] },
      ],
      [
        { path: "islands/site-Card.js", size: 10, contentType: "text/javascript; charset=utf-8" },
        { path: "scripts/script-1.js", size: 8, contentType: "text/javascript; charset=utf-8" },
      ],
    )
    card.document.assets = [
      { kind: "island", name: "site/Card", specifier: "./Card.svelte" },
      { kind: "island", name: "site/Badge", specifier: "./Badge.svelte" },
    ]
    const render = createTemplateComponentRenderer([badge, card])
    const html = render("site/Card", { title: "Hello" }, { footer: "<p>Foot</p>" })
    expect(html).toContain(
      '<script type="module" src="/_wa/c/site/Card@abc123abc123/islands/site-Card.js"></script>',
    )
    expect(html).toContain("<article>Hello</article><p>Foot</p>Badge")
    expect(render("site/Missing", {}, {})).toBeNull()
  })
})
