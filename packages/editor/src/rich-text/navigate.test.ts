import { describe, expect, it } from "vitest"
import { neighbourText } from "./navigate.ts"

const key = (name: string, shiftKey = false) =>
  ({ key: name, shiftKey, altKey: false, ctrlKey: false, metaKey: false }) as const

describe("neighbourText", () => {
  it("maps arrows to edges and canvas order", () => {
    expect(neighbourText(key("ArrowUp"), false)).toEqual({ edge: "up", delta: -1 })
    expect(neighbourText(key("ArrowDown"), false)).toEqual({ edge: "down", delta: 1 })
    expect(neighbourText(key("ArrowLeft"), false)).toEqual({ edge: "backward", delta: -1 })
  })

  it("flips the horizontal arrows in right-to-left text", () => {
    expect(neighbourText(key("ArrowLeft"), true)).toEqual({ edge: "forward", delta: 1 })
    expect(neighbourText(key("ArrowRight"), true)).toEqual({ edge: "backward", delta: -1 })
  })

  it("leaves modified and other keys alone", () => {
    expect(neighbourText(key("ArrowUp", true), false)).toBeNull()
    expect(neighbourText(key("Enter"), false)).toBeNull()
  })
})
