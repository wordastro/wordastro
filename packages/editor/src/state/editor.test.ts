import { createCoreRegistry, fromPlainText, toPlainText, validateDocument } from "@wa/blocks"
import { describe, expect, it } from "vitest"
import { clearStyleAt, fieldsOf, inheritedAt, setStyleAt, styleAt } from "../inspector/fields.ts"
import { EditorState, GROUP_MS } from "./editor.svelte.ts"
import { issuesByKey, loadBlocks } from "./load.ts"
import { createBlock } from "./tree.ts"

const registry = createCoreRegistry()

function setup() {
  let clock = 0
  const state = new EditorState(registry, [], () => clock)
  const tick = (ms: number) => {
    clock += ms
  }
  return { state, tick }
}

const types = (state: EditorState) => state.blocks.map((node) => node._type)
const text = (state: EditorState, index: number) =>
  toPlainText(state.blocks[index]?.attrs.text as never)

describe("EditorState", () => {
  it("inserts after the selection and selects the new block", () => {
    const { state } = setup()
    const heading = state.insert("core/heading")
    const list = state.insert("core/list")
    state.select(heading._key)
    state.insert("core/paragraph")
    expect(types(state)).toEqual(["core/heading", "core/paragraph", "core/list"])
    // A new list focuses its first item.
    expect(list.children?.[0]?._type).toBe("core/list-item")
  })

  it("adds a paragraph before or after a block, never inside a list", () => {
    const { state } = setup()
    const heading = state.insert("core/heading")
    expect(state.insertBeside(heading._key, 0)?._type).toBe("core/paragraph")
    expect(state.insertBeside(heading._key, 1)?._type).toBe("core/paragraph")
    expect(types(state)).toEqual(["core/paragraph", "core/heading", "core/paragraph"])
    const list = state.insert("core/list")
    const item = list.children?.[0]?._key ?? ""
    expect(state.parentOf(item)).toBe(list._key)
    expect(state.parentOf(list._key)).toBeNull()
    expect(state.insertBeside(item, 1)).toBeNull()
  })

  it("puts list items inside the list and other blocks after it", () => {
    const { state } = setup()
    const list = state.insert("core/list")
    const item = list.children?.[0]?._key ?? ""
    expect(state.selected).toBe(item)
    state.insert("core/list-item")
    expect(state.blocks[0]?.children).toHaveLength(2)
    state.select(item)
    state.insert("core/paragraph")
    expect(types(state)).toEqual(["core/list", "core/paragraph"])
  })

  it("moves, duplicates and removes blocks", () => {
    const { state } = setup()
    const a = state.insert("core/paragraph")
    const b = state.insert("core/heading")
    state.move(b._key, -1)
    expect(types(state)).toEqual(["core/heading", "core/paragraph"])
    state.move(b._key, -1)
    expect(types(state)).toEqual(["core/heading", "core/paragraph"])
    state.duplicate(a._key)
    expect(types(state)).toEqual(["core/heading", "core/paragraph", "core/paragraph"])
    expect(new Set(state.blocks.map((node) => node._key)).size).toBe(3)
    state.remove(b._key)
    expect(types(state)).toEqual(["core/paragraph", "core/paragraph"])
  })

  it("drops a block before or after a sibling", () => {
    const { state } = setup()
    const a = state.insert("core/paragraph")
    const b = state.insert("core/heading")
    const c = state.insert("core/quote")
    const keys = () => state.blocks.map((node) => node._key)
    state.drop(a._key, c._key, true)
    expect(keys()).toEqual([b._key, c._key, a._key])
    state.drop(a._key, b._key, false)
    expect(keys()).toEqual([a._key, b._key, c._key])
    state.drop(c._key, b._key, false)
    expect(keys()).toEqual([a._key, c._key, b._key])
    state.drop(a._key, a._key, true)
    expect(keys()).toEqual([a._key, c._key, b._key])
  })

  it("transforms through the registry and keeps the key and text", () => {
    const { state } = setup()
    const node = state.insert("core/paragraph")
    state.setAttrs(node._key, { text: fromPlainText("Hello") })
    expect(state.transform(node._key, "core/heading")).toBe(true)
    expect(state.blocks[0]).toMatchObject({ _type: "core/heading", _key: node._key })
    expect(text(state, 0)).toBe("Hello")
    expect(state.transform(node._key, "core/list")).toBe(true)
    const list = state.blocks[0]
    expect(toPlainText(list?.children?.[0]?.attrs.text as never)).toBe("Hello")
    expect(state.transform(node._key, "core/image")).toBe(false)
    expect(validateDocument(state.blocks, registry).ok).toBe(true)
  })

  it("undoes and redoes, grouping typing in one block", () => {
    const { state, tick } = setup()
    const node = state.insert("core/paragraph")
    const group = `text:${node._key}`
    state.setAttrs(node._key, { text: fromPlainText("H") }, group)
    tick(100)
    state.setAttrs(node._key, { text: fromPlainText("Hi") }, group)
    tick(GROUP_MS + 1)
    state.setAttrs(node._key, { text: fromPlainText("Hi!") }, group)
    state.undo()
    expect(text(state, 0)).toBe("Hi")
    state.undo()
    expect(text(state, 0)).toBe("")
    state.undo()
    expect(state.blocks).toEqual([])
    expect(state.canUndo).toBe(false)
    state.redo()
    state.redo()
    expect(text(state, 0)).toBe("Hi")
    state.setAttrs(node._key, { text: fromPlainText("Bye") })
    expect(state.canRedo).toBe(false)
  })
})

describe("loading and issues", () => {
  it("fills missing and duplicate keys", () => {
    const blocks = loadBlocks([
      { _type: "core/paragraph", _key: "same" },
      { _type: "core/list", _key: "same", children: [{ _type: "core/list-item" }] },
      "junk",
    ])
    expect(blocks).toHaveLength(2)
    expect(blocks[0]?._key).toBe("same")
    expect(blocks[1]?._key).not.toBe("same")
    expect(blocks[1]?.children?.[0]?._key).toMatch(/^[\w-]{8}$/)
  })

  it("maps 422 paths to block keys", () => {
    const list = createBlock(registry, "core/list")
    const blocks = [createBlock(registry, "core/paragraph"), list]
    const issues = issuesByKey(blocks, {
      "content.1.children.0.attrs.text": "Bad text",
      "content.0.attrs.text": "Bad",
      content: "Too large",
      title: "ignored",
    })
    expect(issues.get(list.children?.[0]?._key ?? "")).toEqual(["Bad text"])
    expect(issues.get(blocks[0]?._key ?? "")).toEqual(["Bad"])
    expect(issues.get("")).toEqual(["Too large"])
  })
})

describe("inspector fields", () => {
  it("generates controls from the attrs schema", () => {
    const heading = registry.get("core/heading")
    if (!heading) throw new Error("heading is registered")
    expect(fieldsOf(heading)).toEqual([
      { key: "level", kind: "number" },
      { key: "textAlign", kind: "select", options: ["start", "center", "end"], optional: true },
      { key: "anchor", kind: "text" },
    ])
  })

  it("edits nested style values and prunes empty objects", () => {
    const style = setStyleAt(undefined, ["color", "text"], "accent-1")
    expect(style).toEqual({ color: { text: "accent-1" } })
    expect(setStyleAt(style, ["color", "text"], "")).toEqual({})
  })

  it("stores per-device values under the matching breakpoint", () => {
    const path = ["spacing", "padding", "all"]
    const mobile = setStyleAt(undefined, path, "4", "base")
    const tablet = setStyleAt(mobile, path, "8", "md")
    const desktop = setStyleAt(tablet, path, "12", "lg")
    expect(desktop).toEqual({ spacing: { padding: { all: { base: "4", md: "8", lg: "12" } } } })
    expect(styleAt(desktop, path, "base")).toBe("4")
    expect(styleAt(desktop, path, "md")).toBe("8")
    expect(styleAt(desktop, path, "lg")).toBe("12")
    expect(inheritedAt(mobile, path, "lg")).toBe("4")
    expect(inheritedAt(tablet, path, "lg")).toBe("8")
    expect(clearStyleAt(desktop, path)).toEqual({})
  })
})
