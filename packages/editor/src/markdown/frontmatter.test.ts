import { describe, expect, it } from "vitest"
import { formatFrontMatter, parseFrontMatter } from "./frontmatter.ts"

describe("markdown frontmatter", () => {
  it("round-trips title, excerpt and typed custom fields", () => {
    const md = formatFrontMatter(
      "Menu",
      "Short intro",
      { price: 12, spicy: true, size: "large", tags: ["a", "b"] },
      [
        { slug: "price", type: "number" },
        { slug: "spicy", type: "boolean" },
        { slug: "size", type: "select" },
        { slug: "tags", type: "multiSelect" },
        { slug: "empty", type: "string" },
      ],
      "# Heading\n",
    )
    const parsed = parseFrontMatter(md)
    expect(parsed.error).toBeUndefined()
    expect(parsed.data).toEqual({
      title: "Menu",
      excerpt: "Short intro",
      price: 12,
      spicy: true,
      size: "large",
      tags: ["a", "b"],
    })
    expect(parsed.body).toBe("# Heading\n")
  })

  it("reports malformed frontmatter lines", () => {
    expect(parseFrontMatter("---\nnot a key value\n---\nBody").error).toContain("Line 1")
    expect(parseFrontMatter("# Just a body").hasFrontMatter).toBe(false)
  })
})
