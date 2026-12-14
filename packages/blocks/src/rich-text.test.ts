import { describe, expect, it } from "vitest"
import {
  fromPlainText,
  isSafeHref,
  type RichText,
  richText,
  toHtml,
  toPlainText,
} from "./rich-text.ts"

describe("href allow-list", () => {
  it.each([
    "https://example.com/a?b=c",
    "http://example.com",
    "mailto:a@example.com",
    "tel:+905551112233",
    "/about",
    "../up",
    "#section",
    "?page=2",
    "page.html",
  ])("accepts %s", (href) => expect(isSafeHref(href)).toBe(true))

  it.each([
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    "  javascript:alert(1)",
    "java\tscript:alert(1)",
    "java\nscript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:msgbox",
    "/ok\u0000",
    "",
  ])("rejects %j", (href) => expect(isSafeHref(href)).toBe(false))
})

describe("richText()", () => {
  it("accepts decorators and links that reference a markDef", () => {
    const value = {
      spans: [
        { text: "Bold", marks: ["strong"] },
        { text: " link", marks: ["link:abc"] },
      ],
      markDefs: [{ _key: "abc", _type: "link", href: "https://example.com", target: "_blank" }],
    }
    expect(richText().safeParse(value).success).toBe(true)
  })

  it("rejects unknown marks, dangling links and javascript: hrefs", () => {
    const bad = (value: unknown) => richText().safeParse(value).success
    expect(bad({ spans: [{ text: "x", marks: ["blink"] }] })).toBe(false)
    expect(bad({ spans: [{ text: "x", marks: ["link:nope"] }] })).toBe(false)
    expect(
      bad({
        spans: [{ text: "x", marks: ["link:a"] }],
        markDefs: [{ _key: "a", _type: "link", href: "javascript:alert(1)" }],
      }),
    ).toBe(false)
  })
})

describe("converters", () => {
  const value: RichText = {
    spans: [
      { text: "<b>Hi</b> & ", marks: ["strong"] },
      { text: "there", marks: ["em", "link:k1"] },
    ],
    markDefs: [
      { _key: "k1", _type: "link", href: 'https://example.com/?a=1&b="2"', target: "_blank" },
    ],
  }

  it("round-trips plain text", () => {
    expect(toPlainText(fromPlainText("Hello"))).toBe("Hello")
    expect(toPlainText(value)).toBe("<b>Hi</b> & there")
    expect(fromPlainText("")).toEqual({ spans: [], markDefs: [] })
  })

  it("escapes text and attributes in HTML", () => {
    expect(toHtml(value)).toBe(
      "<strong>&lt;b&gt;Hi&lt;/b&gt; &amp; </strong>" +
        '<a href="https://example.com/?a=1&amp;b=&quot;2&quot;" target="_blank" rel="noopener"><em>there</em></a>',
    )
  })

  it("turns newlines into <br> and drops unsafe links stored before validation", () => {
    expect(
      toHtml({
        spans: [{ text: "a\nb", marks: ["link:x"] }],
        markDefs: [{ _key: "x", _type: "link", href: "javascript:alert(1)" }],
      }),
    ).toBe("a<br>b")
  })
})
