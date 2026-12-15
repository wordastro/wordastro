import { describe, expect, it } from "vitest"
import { resolveBindings } from "./bindings.ts"
import type { BlockNode } from "./document.ts"

const card = (title: string): BlockNode => ({
  _type: "site/Card",
  _key: "card",
  _version: 1,
  attrs: {
    title,
    bindings: { title: { source: "entry", field: "headline" } },
    nested: {
      _type: "core/heading",
    },
  },
})

describe("resolveBindings", () => {
  it("replaces bound props from entry data and keeps stored values on misses", () => {
    const tree: BlockNode[] = [
      {
        ...card("Fallback"),
        children: [
          {
            _type: "site/Badge",
            _key: "badge",
            _version: 1,
            attrs: { label: "Default", bindings: { label: { source: "entry", field: "tag" } } },
          },
        ],
      },
    ]
    const resolved = resolveBindings(tree, { entry: { headline: "From entry", tag: "New" } })
    expect(resolved[0]?.attrs.title).toBe("From entry")
    expect(resolved[0]?.children?.[0]?.attrs.label).toBe("New")
    expect(tree[0]?.attrs.title).toBe("Fallback")

    const missing = resolveBindings(tree, { entry: {} })
    expect(missing[0]?.attrs.title).toBe("Fallback")
    expect(missing[0]?.children?.[0]?.attrs.label).toBe("Default")
  })
})
