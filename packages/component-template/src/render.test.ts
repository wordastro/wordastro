import { describe, expect, it } from "vitest"
import { MAX_ITERATIONS, renderTemplate } from "./render.ts"
import type { TemplateDocument } from "./schema.ts"
import { compileOk } from "./test-helpers.ts"
import { parseTemplateDocument } from "./validate.ts"

const LINK = `---
const { url, label, title } = Astro.props
---
<a href={url} title={title}>{label}</a>`

describe("renderTemplate escaping (XSS)", () => {
  const link = compileOk(LINK)

  it("drops a javascript: href, also with control characters and case", () => {
    for (const url of ["javascript:alert(1)", " JavaScript:alert(1)", "java\tscript:alert(1)"]) {
      expect(renderTemplate(link, { url, label: "x" })).toBe("<a>x</a>")
    }
    expect(renderTemplate(link, { url: "/ok?a=1&b=2", label: "x" })).toBe(
      '<a href="/ok?a=1&amp;b=2">x</a>',
    )
  })

  it("keeps attribute values inside their quotes", () => {
    const html = renderTemplate(link, { url: "/", title: '" onmouseover="alert(1)', label: "x" })
    expect(html).toBe('<a href="/" title="&quot; onmouseover=&quot;alert(1)">x</a>')
  })

  it("escapes <script> in a prop value", () => {
    const html = renderTemplate(link, { url: "/", label: "<script>alert(1)</script>" })
    expect(html).toBe('<a href="/">&lt;script&gt;alert(1)&lt;/script&gt;</a>')
  })

  it("drops on* attributes and srcdoc from a crafted document", () => {
    const doc: TemplateDocument = {
      version: 1,
      props: [],
      bindings: [],
      slots: [],
      assets: [],
      body: [
        {
          t: "el",
          tag: "iframe",
          attrs: [
            { n: "onclick", v: { t: "lit", v: "alert(1)" } },
            { n: "OnLoad", v: { t: "lit", v: "alert(1)" } },
            { n: "srcdoc", v: { t: "lit", v: "<script>alert(1)</script>" } },
            { n: "srcset", v: { t: "lit", v: "/a.png 1x, javascript:alert(1) 2x" } },
            { n: "title", v: { t: "lit", v: "ok" } },
          ],
          children: [],
        },
      ],
    }
    expect(parseTemplateDocument(doc).ok).toBe(true)
    expect(renderTemplate(doc, {})).toBe('<iframe title="ok"></iframe>')
  })

  it("does not reach prototype properties", () => {
    const doc = compileOk(
      `---\nconst { a } = Astro.props\n---\n<p>{a.constructor}{a.__proto__}{a.length}</p>`,
    )
    expect(renderTemplate(doc, { a: {} })).toBe("<p></p>")
    expect(renderTemplate(doc, { a: [1, 2] })).toBe("<p>2</p>")
  })

  it("caps .map iterations", () => {
    const doc = compileOk(
      `---\nconst { list } = Astro.props\n---\n<ul>{list.map((x) => <li />)}</ul>`,
    )
    const html = renderTemplate(doc, { list: Array.from({ length: MAX_ITERATIONS + 50 }) })
    expect(html.split("<li>").length - 1).toBe(MAX_ITERATIONS)
  })
})

describe("parseTemplateDocument", () => {
  const base = { version: 1, props: [], bindings: [], slots: [], assets: [] }

  it("rejects script and style elements and bad tag names", () => {
    for (const tag of ["script", "style", "Img", "a b"]) {
      const body = [{ t: "el", tag, attrs: [], children: [] }]
      expect(parseTemplateDocument({ ...base, body }).ok).toBe(false)
    }
  })

  it("rejects documents that are too deep or too large", () => {
    let node: unknown = { t: "text", v: "x" }
    for (let i = 0; i < 200; i++) node = { t: "frag", children: [node] }
    expect(parseTemplateDocument({ ...base, body: [node] })).toMatchObject({ ok: false })
    const big = [{ t: "text", v: "x".repeat(40_000) }]
    expect(parseTemplateDocument({ ...base, body: Array(10).fill(big[0]) }).ok).toBe(false)
  })
})
