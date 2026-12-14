import { describe, expect, it } from "vitest"
import { shortcutOf } from "./keys.ts"

const press = (
  code: string,
  mods: Partial<Record<"ctrl" | "meta" | "shift" | "alt", boolean>> = {},
) =>
  shortcutOf({
    key: "",
    code,
    ctrlKey: Boolean(mods.ctrl),
    metaKey: Boolean(mods.meta),
    shiftKey: Boolean(mods.shift),
    altKey: Boolean(mods.alt),
  })

describe("shortcutOf", () => {
  it("maps the history keys", () => {
    expect(press("KeyZ", { ctrl: true })).toBe("undo")
    expect(press("KeyZ", { meta: true, shift: true })).toBe("redo")
    expect(press("KeyY", { ctrl: true })).toBe("redo")
  })

  it("maps the block menu keys", () => {
    expect(press("KeyD", { ctrl: true, shift: true })).toBe("duplicate")
    expect(press("KeyZ", { shift: true, alt: true })).toBe("remove")
    expect(press("KeyT", { ctrl: true, alt: true })).toBe("insertBefore")
    expect(press("KeyY", { ctrl: true, alt: true })).toBe("insertAfter")
    expect(press("KeyH", { shift: true, alt: true })).toBe("shortcuts")
  })

  it("ignores plain typing and other combinations", () => {
    expect(press("KeyZ")).toBeNull()
    expect(press("KeyD", { ctrl: true })).toBeNull()
    expect(press("KeyZ", { ctrl: true, alt: true })).toBeNull()
  })
})
