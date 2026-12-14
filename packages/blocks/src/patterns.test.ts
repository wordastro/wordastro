import { describe, expect, it } from "vitest"
import type { BlockNode } from "./document.ts"
import { applyOverrides } from "./patterns.ts"

const para = (key: string, text: string): BlockNode => ({
  _type: "core/paragraph",
  _key: key,
  _version: 1,
  attrs: { text: { spans: [{ text }] } },
})

describe("applyOverrides", () => {
  it("merges page overrides by block key across children and slots", () => {
    const tree: BlockNode[] = [
      {
        _type: "site/Card",
        _key: "card",
        _version: 1,
        attrs: { title: "Default" },
        children: [para("body", "Body")],
        slots: { footer: [para("foot", "Footer")] },
      },
    ]
    const [out] = applyOverrides(tree, {
      card: { title: "Page title" },
      body: { text: { spans: [{ text: "Page body" }] } },
      foot: { text: { spans: [{ text: "Page footer" }] } },
      missing: { title: "Ignored" },
    })
    expect(out?.attrs.title).toBe("Page title")
    expect(out?.children?.[0]?.attrs.text).toEqual({ spans: [{ text: "Page body" }] })
    expect(out?.slots?.footer?.[0]?.attrs.text).toEqual({ spans: [{ text: "Page footer" }] })
    expect(tree[0]?.attrs.title).toBe("Default")
  })
})
