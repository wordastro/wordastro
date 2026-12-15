import { describe, expect, it } from "vitest"
import { z } from "zod"
import { defineComponentBlock } from "./component-block.ts"
import { coreBlocks, createCoreRegistry } from "./core.ts"
import { type BlockDefinition, createRegistry, defineBlock } from "./define.ts"
import { MAX_DOCUMENT_BYTES } from "./document.ts"
import { validateDocument } from "./validate.ts"

const text = (value: string) => ({ spans: [{ text: value }] })
const para = (key: string, value = "Hi") => ({
  _type: "core/paragraph",
  _key: key,
  attrs: { text: text(value) },
})

const ok = (input: unknown, registry = createCoreRegistry()) => {
  const result = validateDocument(input, registry)
  if (!result.ok) throw new Error(JSON.stringify(result.issues))
  return result
}
const issues = (input: unknown, registry = createCoreRegistry()) => {
  const result = validateDocument(input, registry)
  if (result.ok) throw new Error("expected issues")
  return result.issues
}

describe("validateDocument", () => {
  it("accepts every core block example", () => {
    for (const block of coreBlocks.filter((b) => b.example)) {
      const doc = [
        {
          _type: block.name,
          _key: "ex",
          attrs: block.example?.attrs,
          children: block.example?.children,
        },
      ]
      const parent = block.parent?.[0]
      ok(parent ? [{ _type: parent, _key: "p", children: doc }] : doc)
    }
  })

  it("normalises defaults, version and keys", () => {
    const { blocks } = ok([{ _type: "core/heading", _key: "h1", attrs: { text: text("T") } }])
    expect(blocks[0]).toEqual({
      _type: "core/heading",
      _key: "h1",
      _version: 1,
      attrs: { level: 2, text: { spans: [{ text: "T", marks: [] }], markDefs: [] } },
    })
  })

  it("normalises the navigation block defaults", () => {
    const { blocks } = ok([{ _type: "core/navigation", _key: "nav", attrs: {} }])
    expect(blocks[0]).toMatchObject({
      _type: "core/navigation",
      attrs: {
        menuRef: "primary",
        overlayMenu: "mobile",
        openSubmenusOnClick: false,
        showSubmenuIcon: true,
        orientation: "horizontal",
        justify: "start",
      },
    })
  })

  it("reports attr errors with a field path", () => {
    const result = issues([
      para("a"),
      { _type: "core/heading", _key: "b", attrs: { level: 9, text: text("x") } },
    ])
    expect(result).toEqual([{ path: "1.attrs.level", message: expect.any(String) }])
    expect(issues("nope")[0]?.path).toBe("")
    expect(issues([{ _key: "x" }])[0]?.path).toBe("0")
  })

  it("replaces missing, malformed and duplicate keys, keeping the first", () => {
    const { blocks } = ok([
      para("same"),
      para("same"),
      { ...para("x"), _key: undefined },
      para("bad key!"),
    ])
    const keys = blocks.map((b) => b._key)
    expect(keys[0]).toBe("same")
    expect(new Set(keys).size).toBe(4)
    for (const key of keys.slice(1)) expect(key).toMatch(/^[A-Za-z0-9_-]{8}$/)
  })

  it("preserves unknown blocks as core/missing and survives a second pass", () => {
    const plugin = {
      _type: "acme/chart",
      _key: "c1",
      _version: 3,
      attrs: { data: [1, 2] },
      children: [para("in")],
    }
    const first = ok([plugin]).blocks
    expect(first[0]).toMatchObject({
      _type: "core/missing",
      _key: "c1",
      attrs: { originalType: "acme/chart", original: plugin },
    })
    expect(ok(first).blocks).toEqual(first)
  })

  it("runs migrate for older versions", () => {
    const quoteV2 = defineBlock({
      name: "acme/quote",
      title: "Quote",
      category: "text",
      version: 2,
      attrs: z.object({ body: z.string() }),
      migrate: (from, attrs) => (from === 1 ? { body: String(attrs.text) } : attrs),
    })
    const registry = createRegistry([quoteV2])
    const { blocks } = ok(
      [{ _type: "acme/quote", _key: "q", _version: 1, attrs: { text: "old" } }],
      registry,
    )
    expect(blocks[0]).toMatchObject({ _version: 2, attrs: { body: "old" } })
    expect(() => defineBlock({ ...quoteV2, migrate: undefined })).toThrow(/without migrate/)
  })

  it("enforces parent and allowedBlocks", () => {
    const item = { _type: "core/list-item", _key: "i", attrs: { text: text("x") } }
    expect(issues([item])[0]?.message).toMatch(/must be inside core\/list/)
    expect(issues([{ _type: "core/list", _key: "l", children: [para("p")] }])[0]).toMatchObject({
      path: "0.children.0",
      message: expect.stringMatching(/not allowed inside core\/list/),
    })
    expect(issues([{ ...para("p"), children: [para("c")] }])[0]?.path).toBe("0.children")
    const nested = ok([
      {
        _type: "core/group",
        _key: "g",
        children: [{ _type: "core/quote", _key: "q", children: [para("p")] }],
      },
    ])
    expect(nested.blocks[0]?.children?.[0]?.children?.[0]?._key).toBe("p")
  })

  it("drops invalid classes with a warning and accepts an injected validator", () => {
    const result = ok([{ ...para("a"), className: "mt-4 [behavior:url(x)] md:text-lg" }])
    expect(result.blocks[0]?.className).toBe("mt-4 md:text-lg")
    expect(result.warnings).toEqual([
      { path: "0.className", message: 'Dropped class "[behavior:url(x)]"' },
    ])
    const strict = validateDocument([{ ...para("a"), className: "mt-4" }], createCoreRegistry(), {
      isValidClass: () => false,
    })
    expect(strict.ok && strict.blocks[0]?.className).toBeUndefined()
  })

  it("rejects malformed style objects", () => {
    expect(issues([{ ...para("a"), style: { color: { text: "x;}".repeat(50) } } }])[0]?.path).toBe(
      "0.style.color.text",
    )
  })

  it("rejects documents over 2 MB", () => {
    const big = [para("a", "x".repeat(MAX_DOCUMENT_BYTES))]
    expect(issues(big)[0]?.message).toMatch(/2 MB/)
  })

  it("lists blocks by category and refuses duplicates", () => {
    const registry = createCoreRegistry()
    expect(registry.list("media").map((b) => b.name)).toEqual(["core/image", "core/cover"])
    expect(() => registry.register(coreBlocks[0] as BlockDefinition)).toThrow(/already registered/)
  })

  it("validates template component blocks with default and named slots", () => {
    const registry = createCoreRegistry()
    registry.register(
      defineComponentBlock({
        name: "site/Price",
        title: "Price",
        fields: [
          { name: "title", type: "string" },
          { name: "amount", type: "number" },
        ],
      }),
    )
    const { blocks } = ok(
      [
        {
          _type: "site/Price",
          _key: "p",
          attrs: { title: "Pro" },
          children: [para("child")],
          slots: { footer: [para("foot")] },
        },
      ],
      registry,
    )
    expect(blocks[0]?.children?.[0]?._key).toBe("child")
    expect(blocks[0]?.slots?.footer?.[0]?._key).toBe("foot")
    expect(issues([{ ...para("p"), slots: {} }], registry)[0]?.path).toBe("0.slots")
    const badType = issues(
      [{ _type: "site/Price", _key: "p", attrs: { title: "Pro", amount: "free" } }],
      registry,
    )
    expect(badType[0]?.path).toBe("0.attrs.amount")
  })
})
