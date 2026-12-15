import type { BlockNode } from "@wa/blocks"
import { describe, expect, it } from "vitest"
import { insertBlock, moveBlock, removeBlock, updateBlock } from "./block-edit.ts"

const block = (key: string, text: string): BlockNode => ({
  _type: "core/paragraph",
  _key: key,
  _version: 1,
  attrs: { text: { spans: [{ text }] } },
})

describe("block edit operations", () => {
  it("inserts, updates, moves and removes blocks without mutating the input", () => {
    const tree = [block("a", "A"), block("b", "B")]
    const inserted = insertBlock(tree, {
      block: block("c", "C") as unknown as Record<string, unknown>,
    })
    expect(inserted.map((node) => node._key)).toEqual(["a", "b", "c"])
    expect(tree.map((node) => node._key)).toEqual(["a", "b"])

    const moved = moveBlock(inserted, { key: "c", targetKey: "a", position: "before" })
    expect(moved.map((node) => node._key)).toEqual(["c", "a", "b"])

    const updated = updateBlock(moved, {
      key: "a",
      attrs: { className: "text-primary" },
      className: "mt-4",
    })
    expect(updated.find((node) => node._key === "a")).toMatchObject({
      attrs: { className: "text-primary" },
      className: "mt-4",
    })

    const removed = removeBlock(updated, "b")
    expect(removed.map((node) => node._key)).toEqual(["c", "a"])
  })

  it("rejects moving a block into itself and replaces while keeping the key", () => {
    const group: BlockNode = {
      _type: "core/group",
      _key: "g",
      _version: 1,
      attrs: { tagName: "div" },
      children: [block("child", "Child")],
    }
    expect(() => moveBlock([group], { key: "g", targetKey: "child", position: "before" })).toThrow(
      /inside itself/,
    )
    const replaced = updateBlock([block("a", "A")], {
      key: "a",
      block: { ...block("new", "Replaced") },
    })
    expect(replaced[0]).toMatchObject({
      _key: "a",
      attrs: { text: { spans: [{ text: "Replaced" }] } },
    })
  })
})
