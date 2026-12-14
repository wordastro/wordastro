import { describe, expect, it } from "vitest"
import { Slash } from "./slash.svelte.ts"

describe("Slash", () => {
  it("opens on a slash word, filters and closes on other text", () => {
    const slash = new Slash()
    slash.follow("a", "/")
    expect([slash.key, slash.query]).toEqual(["a", ""])
    slash.follow("a", "/head")
    expect(slash.query).toBe("head")
    slash.follow("a", "/head ing")
    expect(slash.key).toBeNull()
    slash.follow("b", "hello")
    expect(slash.key).toBeNull()
  })

  it("wraps the highlighted match", () => {
    const slash = new Slash()
    slash.follow("a", "/")
    slash.move(-1, 3)
    expect(slash.index).toBe(2)
    slash.move(1, 3)
    expect(slash.index).toBe(0)
  })
})
