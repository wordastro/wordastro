import { describe, expect, it } from "vitest"
import { checkStructure, type MenuNodeRef, moveMenuItem } from "./menu-structure.ts"

const flat = (...ids: string[]): MenuNodeRef[] => ids.map((id) => ({ id, parentId: null }))
const show = (list: MenuNodeRef[]) => list.map((row) => `${row.id}<${row.parentId ?? ""}`)

describe("moveMenuItem", () => {
  it("moves up, down and to the top among siblings", () => {
    expect(show(moveMenuItem(flat("a", "b", "c"), "c", "up"))).toEqual(["a<", "c<", "b<"])
    expect(show(moveMenuItem(flat("a", "b", "c"), "a", "down"))).toEqual(["b<", "a<", "c<"])
    expect(show(moveMenuItem(flat("a", "b", "c"), "c", "top"))).toEqual(["c<", "a<", "b<"])
  })

  it("nests under the previous sibling and moves back out after the parent", () => {
    const nested = moveMenuItem(flat("a", "b", "c"), "b", "under")
    expect(show(nested)).toEqual(["a<", "b<a", "c<"])
    expect(show(moveMenuItem(nested, "b", "out"))).toEqual(["a<", "b<", "c<"])
    // The first item has nothing to nest under.
    expect(show(moveMenuItem(flat("a", "b"), "a", "under"))).toEqual(["a<", "b<"])
  })
})

describe("checkStructure", () => {
  const known = new Set(["a", "b", "c"])
  it("rejects cycles, foreign parents and missing items", () => {
    const cycle = [
      { id: "a", parentId: "b" },
      { id: "b", parentId: "a" },
      { id: "c", parentId: null },
    ]
    expect(() => checkStructure(cycle, known)).toThrow()
    expect(() => checkStructure([...flat("a", "b"), { id: "c", parentId: "x" }], known)).toThrow()
    expect(() => checkStructure(flat("a", "b"), known)).toThrow()
    expect(() => checkStructure(flat("a", "b", "c"), known)).not.toThrow()
  })

  it("rejects nesting deeper than six levels", () => {
    const ids = ["1", "2", "3", "4", "5", "6", "7"]
    const chain = ids.map((id, index) => ({
      id,
      parentId: index ? (ids[index - 1] as string) : null,
    }))
    expect(() => checkStructure(chain, new Set(ids))).toThrow()
    expect(() => checkStructure(chain.slice(0, 6), new Set(ids.slice(0, 6)))).not.toThrow()
  })
})
