import { describe, expect, it } from "vitest"
import { coreBlocks, createCoreRegistry } from "../core.ts"
import type { BlockNode } from "../document.ts"
import { validateDocument } from "../validate.ts"
import { fromMarkdown, MarkdownError } from "./from-markdown.ts"
import { splitFrontMatter } from "./front-matter.ts"
import { stripKeys } from "./same.ts"
import { toMarkdown } from "./to-markdown.ts"

const registry = createCoreRegistry()
const valid = (input: unknown[]): BlockNode[] => {
  const result = validateDocument(input, registry)
  if (!result.ok) throw new Error(JSON.stringify(result.issues))
  return result.blocks
}
const span = (text: string, ...marks: string[]) => ({ text, marks })
const rt = (spans: { text: string; marks: string[] }[], markDefs: unknown[] = []) => ({
  spans,
  markDefs,
})
const para = (text: unknown, extra: Record<string, unknown> = {}) => ({
  _type: "core/paragraph",
  attrs: { text },
  ...extra,
})
const item = (text: string, children: unknown[] = []) => ({
  _type: "core/list-item",
  attrs: { text: rt([span(text)]) },
  children,
})
const roundTrip = (blocks: BlockNode[]) => fromMarkdown(toMarkdown(blocks, registry), registry)
const expectRoundTrip = (input: unknown[]) => {
  const blocks = valid(input)
  expect(stripKeys(roundTrip(blocks))).toEqual(stripKeys(blocks))
}
const link = (href: string, extra = {}) => ({ _key: "l1", _type: "link", href, ...extra })

describe("blocks → markdown → blocks", () => {
  it.each(coreBlocks.filter((block) => block.example).map((block) => [block.name, block]))(
    "keeps the %s example",
    (_name, block) => {
      const node = {
        _type: block.name,
        attrs: block.example?.attrs,
        children: block.example?.children,
      }
      const wrapped =
        block.name === "core/list-item" ? { _type: "core/list", attrs: {}, children: [node] } : node
      expectRoundTrip([wrapped])
    },
  )

  it.each(["strong", "em", "strike-through", "code", "underline", "sub", "sup"])(
    "keeps the %s mark",
    (mark) => expectRoundTrip([para(rt([span("a "), span("marked", mark), span(" b")]))]),
  )

  it("keeps nested marks, links and hard breaks", () => {
    expectRoundTrip([
      para(rt([span("bold "), span("both", "strong", "em"), span(" x\ny")])),
      para(
        rt(
          [span("see "), span("site", "link:l1"), span(" now", "em")],
          [link("https://a.example/")],
        ),
      ),
      para(rt([span("ext", "link:l1")], [link("/x", { target: "_blank", rel: "nofollow" })])),
      para(rt([span("code", "strong", "code")])),
    ])
  })

  it("writes native Markdown for plain blocks", () => {
    const md = toMarkdown(
      valid([
        { _type: "core/heading", attrs: { level: 3, text: rt([span("Title")]) } },
        para(rt([span("Hi "), span("there", "strong")])),
        {
          _type: "core/list",
          attrs: { ordered: true, start: 3 },
          children: [item("one", [{ _type: "core/list", attrs: {}, children: [item("deep")] }])],
        },
        { _type: "core/quote", attrs: {}, children: [para(rt([span("q")]))] },
        { _type: "core/image", attrs: { url: "/a.jpg", alt: "A" } },
        { _type: "core/html", attrs: { content: "<div>x</div>" } },
      ]),
      registry,
    )
    expect(md).toBe(
      "### Title\n\nHi **there**\n\n3. one\n   - deep\n\n> q\n\n![A](/a.jpg)\n\n<div>x</div>\n",
    )
  })

  it("keeps styled blocks, groups, adjacent lists and missing blocks in :::wa directives", () => {
    const input = [
      {
        _type: "core/group",
        attrs: { tagName: "section" },
        style: { color: { text: "primary" } },
        children: [
          para(rt([span("inside")]), { className: "mt-4" }),
          { _type: "core/group", attrs: {}, children: [para(rt([span("deeper")]))] },
        ],
      },
      { _type: "core/list", attrs: {}, children: [item("a")] },
      { _type: "core/list", attrs: {}, children: [item("b")] },
      { _type: "core/heading", attrs: { level: 2, text: rt([span("x")]), anchor: "x" } },
      { _type: "core/list", attrs: { ordered: true, reversed: true }, children: [item("r")] },
      { _type: "plugin/thing", attrs: { a: 1 } },
      para(rt([])),
    ]
    const md = toMarkdown(valid(input), registry)
    expect(md).toContain(':::wa{type="core/group"}')
    expect(md).toContain("inside")
    expectRoundTrip(input)
  })
})

describe("markdown → blocks", () => {
  it("parses plain Markdown", () => {
    const md =
      '# Hello\n\nSome *em* and [a link](https://x.example "t").\n\n- one\n- two\n  1. deep\n\n> quoted\n\n```\n<b>\n```\n\nhttps://bare.example and ref [r][1]\n\n[1]: /ref\n'
    const blocks = fromMarkdown(md, registry)
    expect(blocks.map((block) => block._type)).toEqual([
      "core/heading",
      "core/paragraph",
      "core/list",
      "core/quote",
      "core/html",
      "core/paragraph",
    ])
    expect(stripKeys(blocks[1]?.attrs.text)).toEqual({
      spans: [span("Some "), span("em", "em"), span(" and "), span("a link", "link:#0"), span(".")],
      markDefs: [{ _key: "#0", _type: "link", href: "https://x.example" }],
    })
    expect(blocks[2]?.children?.[1]?.children?.[0]?.attrs).toEqual({ ordered: true })
    expect(blocks[4]?.attrs.content).toBe("<pre><code>&lt;b&gt;</code></pre>")
    const last = stripKeys(blocks[5]?.attrs.text) as { spans: unknown[] }
    expect(last.spans).toEqual([span("https://bare.example and ref "), span("r", "link:#0")])
  })

  it("keeps unsafe input safe", () => {
    const blocks = fromMarkdown(
      "[x](javascript:alert(1)) ![i](javascript:alert(2))\n\n![only](javascript:alert(3))\n\n<script>alert(4)</script>\n",
      registry,
    )
    expect(JSON.stringify(blocks)).not.toMatch(/"href":"javascript|"url":"javascript/)
    expect(blocks[0]?.attrs.text).toEqual({ spans: [span("x i")], markDefs: [] })
    expect(blocks.map((block) => block._type)).toEqual(["core/paragraph", "core/html"])
    expect(blocks[1]?.attrs.content).toBe("<script>alert(4)</script>") // sanitised by the renderer
  })

  it("rejects invalid :::wa payloads", () => {
    expect(() =>
      fromMarkdown(':::wa{type="core/heading"}\n```json\n{bad\n```\n:::\n', registry),
    ).toThrow(MarkdownError)
    expect(() =>
      fromMarkdown(
        ':::wa{type="core/image"}\n```json\n{"attrs":{"url":"javascript:x"}}\n```\n:::\n',
        registry,
      ),
    ).toThrow(MarkdownError)
  })

  it("reads the front matter title", () => {
    expect(splitFrontMatter('---\ntitle: "Hi there"\ndate: x\n---\n# Body\n')).toEqual({
      title: "Hi there",
      body: "# Body\n",
    })
    expect(splitFrontMatter("# No front matter")).toEqual({ body: "# No front matter" })
  })
})
