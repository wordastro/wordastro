import type { BlockNode } from "@wa/blocks"
import { describe, expect, it } from "vitest"
import { assistantContext } from "./assistant-context.ts"
import { applyColor, applyPalette, designAccent, mixColor, suggestPalettes } from "./palette.ts"

const block = (
  type: string,
  key: string,
  attrs: Record<string, unknown> = {},
  children?: BlockNode[],
): BlockNode => ({
  _type: type,
  _key: key,
  _version: 1,
  attrs,
  ...(children ? { children } : {}),
})

const design: BlockNode[] = [
  block("core/cover", "home-cover", { overlayColor: "#e8865e" }, [
    block("core/heading", "home-title", { level: 1, text: { spans: [{ text: "Ridgeline" }] } }),
  ]),
  block("core/group", "home-services", {}, [
    block("core/heading", "services-title", {
      level: 2,
      text: { spans: [{ text: "Services" }] },
    }),
  ]),
]

describe("color palettes", () => {
  it("derives the first palette from the current cover accent", () => {
    expect(designAccent(design)).toBe("#e8865e")
    expect(mixColor("#000000", "#ffffff", 0.5)).toBe("#808080")
    const palettes = suggestPalettes(design)
    expect(palettes).toHaveLength(4)
    expect(palettes[0]?.colors.accent).toBe("#e8865e")
    expect(palettes[1]?.name).toBe("Forest & Grey")
  })

  it("applies a palette to the selected heading or to the whole site", () => {
    const colors = suggestPalettes(design)[1]?.colors
    if (!colors) throw new Error("missing palette")
    const single = applyPalette(design, "services-title", colors)
    expect(single?.[1]?.children?.[0]?.style).toEqual({ color: { text: colors.text } })
    expect(single?.[0]?.style).toBeUndefined()

    const site = applyPalette(design, null, colors)
    expect(site?.[0]?.attrs.overlayColor).toBe(colors.accent)
    expect(site?.[0]?.style).toEqual({ color: { text: colors.text } })
    expect(site?.[1]?.style).toEqual({
      color: { text: colors.text, background: colors.background },
    })
    expect(applyPalette(design, "missing", colors)).toBeNull()
  })

  it("applies one custom color role to the selection or whole site", () => {
    const textColor = applyColor(design, "services-title", "text", "#123456")
    expect(textColor?.[1]?.children?.[0]?.style).toEqual({ color: { text: "#123456" } })
    const background = applyColor(design, "home-services", "background", "#abcdef")
    expect(background?.[1]?.style).toEqual({ color: { background: "#abcdef" } })
    const site = applyColor(design, null, "accent", "#00aa88")
    expect(site?.[0]?.attrs.overlayColor).toBe("#00aa88")
    expect(site?.[0]?.style).toBeUndefined()
    expect(applyColor(design, "missing", "text", "#123456")).toBeNull()
  })
})

describe("assistant context", () => {
  it("names the selected block and its position in the tree", () => {
    const context = assistantContext(JSON.stringify(design), {
      key: "services-title",
      type: "core/heading",
      title: "Heading",
    })
    expect(context).toContain('Selected block: core/heading "Services"')
    expect(context).toContain("inside core/group")
    expect(context).toContain("position 1 of 1")
    expect(context).toContain("AFTER the selected block")
  })
})
