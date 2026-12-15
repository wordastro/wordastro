import { describe, expect, it } from "vitest"
import { analyzeSeo, parseMarkdownBody } from "./seo-analysis.ts"

const repeat = (text: string, count: number) => Array.from({ length: count }, () => text).join(" ")

describe("on-page SEO analysis", () => {
  it("parses Markdown headings, links, images and words", () => {
    const parsed = parseMarkdownBody(
      "# Title\n\nSome **bold** text with a [link](/a/) and ![alt](/i.png).\n\n- item",
    )
    expect(parsed.headings).toEqual(["Title"])
    expect(parsed.links).toBe(1)
    expect(parsed.images).toEqual(["alt"])
    expect(parsed.plain).toContain("Some bold text")
    expect(parsed.words.length).toBeGreaterThan(5)
  })

  it("scores a focused article high and lists every check", () => {
    const body = [
      "## Burrow guide basics",
      "",
      "A burrow guide starts with a quiet entrance. ",
      repeat("Wombats dig deep tunnels with strong claws and patient habits.", 45),
      repeat("A burrow guide mentions light, soil and safety for the colony.", 6),
      "",
      "Read the [field notes](/notes/) and the [safety page](/safety/).",
      "",
      "![A wombat burrow](/burrow.png)",
    ].join("\n")
    const analysis = analyzeSeo({
      title: "The burrow guide",
      description: "A practical burrow guide for wombat watchers.",
      keyphrase: "burrow guide",
      slug: "burrow-guide",
      body,
    })
    expect(analysis.score).not.toBeNull()
    expect(analysis.score ?? 0).toBeGreaterThanOrEqual(80)
    expect(analysis.wordCount).toBeGreaterThan(300)
    expect(analysis.checks.map((check) => check.id)).toContain("keyphrase-title")
    expect(analysis.checks.find((check) => check.id === "image-alt")?.status).toBe("good")
    expect(analysis.readability).toBeGreaterThan(0)
  })

  it("returns no score without a focus keyphrase and flags short text", () => {
    const analysis = analyzeSeo({
      title: "Short note",
      body: "Only a few words here.",
    })
    expect(analysis.score).toBeNull()
    expect(analysis.checks.find((check) => check.id === "content-length")?.status).toBe("bad")
    expect(analysis.checks.some((check) => check.id === "keyphrase-title")).toBe(false)
  })
})
