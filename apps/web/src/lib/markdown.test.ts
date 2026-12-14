import { describe, expect, it, vi } from "vitest"

// The block renderer needs Astro's container; unit tests only check that valid payloads reach it.
vi.mock("./markdown-blocks", () => ({
  renderBlocks: async (blocks: { _type: string }[]) =>
    `<div data-wa-block>${blocks.map((block) => block._type).join(",")}</div>`,
}))

const { renderMarkdown } = await import("./markdown")

describe("DB Markdown pipeline", () => {
  it("adds heading ids and autolinks", async () => {
    const { html, metadata } = await renderMarkdown("# Hello\n\n## Field log\n")
    expect(html).toContain('<h2 id="field-log">')
    expect(html).toContain('href="#field-log"')
    expect(metadata?.headings).toEqual([
      { depth: 1, slug: "hello", text: "Hello" },
      { depth: 2, slug: "field-log", text: "Field log" },
    ])
  })

  it("marks external links noopener noreferrer", async () => {
    const { html } = await renderMarkdown("[site](https://example.com/)\n")
    expect(html).toContain('href="https://example.com/"')
    expect(html).toContain('target="_blank"')
    expect(html).toContain("noopener")
    expect(html).toContain("noreferrer")
  })

  it("highlights a fenced code block with Shiki", async () => {
    const { html } = await renderMarkdown("```js\nconst burrow = 1\n```\n")
    expect(html).toContain("astro-code")
    expect(html).toContain("const")
    expect(html).toContain("burrow")
    expect(html).toContain("</span>")
  })

  it("removes raw HTML, including script tags", async () => {
    const { html } = await renderMarkdown("Before\n\n<script>alert(1)</script>\n\nAfter\n")
    expect(html).not.toContain("<script")
    expect(html).not.toContain("alert(1)")
    expect(html).toContain("Before")
    expect(html).toContain("After")
  })

  it("renders an escaped :field value from entry data", async () => {
    const { html } = await renderMarkdown('Price: :field{name="price"}\n', {
      price: "<b>$5</b>",
    })
    expect(html).toContain("&#x3C;b>$5&#x3C;/b>")
    expect(html).not.toContain("<b>$5</b>")
  })

  it("renders a valid :::wa payload through the block renderer", async () => {
    const payload =
      ':::wa{type="core/paragraph"}\n```json\n{"attrs":{"text":{"spans":[{"text":"Hi","marks":[]}]}}}\n```\n:::\n'
    const { html } = await renderMarkdown(payload)
    expect(html).toContain("data-wa-block")
    expect(html).toContain("core/paragraph")
    expect(html).not.toContain(":::wa")
  })

  it("skips and logs an invalid :::wa payload without breaking the page", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    const { html } = await renderMarkdown(
      'Before\n\n:::wa{type="core/heading"}\n```json\n{bad\n```\n:::\n\nAfter\n',
    )
    expect(html).toContain("Before")
    expect(html).toContain("After")
    expect(html).not.toContain("data-wa-block")
    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
  })
})
