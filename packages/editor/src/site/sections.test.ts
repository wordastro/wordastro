import type { BlockNode } from "@wa/blocks"
import { describe, expect, it } from "vitest"
import { insertSection, sectionAnchor } from "./sections.ts"

const text = (value: string) => ({ spans: [{ text: value }] })
const block = (
  type: string,
  key: string,
  attrs: Record<string, unknown>,
  children?: BlockNode[],
): BlockNode => ({ _type: type, _key: key, _version: 1, attrs, ...(children ? { children } : {}) })

const design: BlockNode[] = [
  block("core/cover", "cover", { overlayColor: "#e8865e" }, [
    block("core/heading", "hero-title", { level: 1, text: text("Ridgeline") }),
  ]),
  block("core/group", "services", {}, [
    block("core/heading", "services-title", { level: 2, text: text("Services") }),
  ]),
]

describe("section insertion", () => {
  it("finds the top-level section holding the selected block", () => {
    expect(sectionAnchor(design, "services-title")).toEqual({ key: "services", label: "Services" })
    expect(sectionAnchor(design, "hero-title")).toEqual({ key: "cover", label: "Ridgeline" })
    expect(sectionAnchor(design, "missing")).toBeNull()
    expect(sectionAnchor(design, null)).toBeNull()
  })

  it("inserts a section before/after the selected section or at top/end", () => {
    const after = insertSection(design, "text", "services", "after")
    expect(after.blocks.map((item) => item._key)).toHaveLength(3)
    expect(after.blocks.at(-1)?._key).toBe(after.insertedKey)
    expect(after.blocks.at(-1)?._type).toBe("core/group")

    const before = insertSection(design, "columns", "services", "before")
    expect(before.blocks[1]?._key).toBe(before.insertedKey)

    const top = insertSection(design, "callout", null, "top")
    expect(top.blocks[0]?._key).toBe(top.insertedKey)
    const end = insertSection(design, "callout", null, "end")
    expect(end.blocks.at(-1)?._key).toBe(end.insertedKey)
  })
})
