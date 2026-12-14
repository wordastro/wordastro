import { Editor } from "@tiptap/core"
import type { RichText } from "@wa/blocks"
import { describe, expect, it } from "vitest"
import { fromProseMirror, MARKS, type PmNode, toProseMirror } from "./convert.ts"
import { createExtensions } from "./extensions.ts"

const link = {
  _key: "abc",
  _type: "link" as const,
  href: "https://example.com",
  target: "_blank" as const,
  rel: "nofollow",
}

const CASES: [string, RichText][] = [
  ["empty", { spans: [], markDefs: [] }],
  ["plain", { spans: [{ text: "Hello", marks: [] }], markDefs: [] }],
  ...Object.keys(MARKS).map((mark): [string, RichText] => [
    mark,
    {
      spans: [
        { text: "a ", marks: [] },
        { text: "b", marks: [mark] },
      ],
      markDefs: [],
    },
  ]),
  ["link", { spans: [{ text: "go", marks: ["strong", "link:abc"] }], markDefs: [link] }],
  ["line break", { spans: [{ text: "one\ntwo", marks: ["em"] }], markDefs: [] }],
]

describe("rich text conversion", () => {
  it.each(CASES)("round trips %s as JSON", (_, value) => {
    expect(fromProseMirror(toProseMirror(value))).toEqual(value)
  })

  // Through a real TipTap schema: marks it does not know, or attrs it drops, would show up here.
  it.each(CASES)("round trips %s through TipTap", (_, value) => {
    const editor = new Editor({ extensions: createExtensions(), content: toProseMirror(value) })
    expect(fromProseMirror(editor.getJSON() as PmNode)).toEqual(value)
    editor.destroy()
  })

  it("drops unsafe links in the editor", () => {
    const value: RichText = {
      spans: [{ text: "x", marks: ["link:bad"] }],
      markDefs: [{ _key: "bad", _type: "link", href: "javascript:alert(1)" }],
    }
    const editor = new Editor({ extensions: createExtensions(), content: toProseMirror(value) })
    expect(fromProseMirror(editor.getJSON() as PmNode)).toEqual({
      spans: [{ text: "x", marks: [] }],
      markDefs: [],
    })
    editor.destroy()
  })

  it("gives new links a key and merges equal neighbours", () => {
    const out = fromProseMirror({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "a", marks: [{ type: "bold" }] },
            { type: "text", text: "b", marks: [{ type: "bold" }] },
            { type: "text", text: "c", marks: [{ type: "link", attrs: { href: "/x" } }] },
          ],
        },
      ],
    })
    expect(out.spans[0]).toEqual({ text: "ab", marks: ["strong"] })
    expect(out.markDefs[0]?.href).toBe("/x")
    expect(out.spans[1]?.marks).toEqual([`link:${out.markDefs[0]?._key}`])
  })
})
