import { describe, expect, it, vi } from "vitest"
import { closeOnBackdrop } from "./dialog.ts"

function click(target: "dialog" | "child", x: number, y: number) {
  const dialog = {
    close: vi.fn(),
    getBoundingClientRect: () => ({ left: 100, right: 300, top: 100, bottom: 200 }),
  }
  const event = {
    currentTarget: dialog,
    target: target === "dialog" ? dialog : {},
    clientX: x,
    clientY: y,
  }
  closeOnBackdrop(event as unknown as MouseEvent)
  return dialog.close
}

describe("closeOnBackdrop", () => {
  it("closes on a backdrop click outside the box", () => {
    expect(click("dialog", 50, 50)).toHaveBeenCalledOnce()
  })

  it("keeps the dialog open for clicks on its padding or content", () => {
    expect(click("dialog", 150, 150)).not.toHaveBeenCalled()
    expect(click("child", 50, 50)).not.toHaveBeenCalled()
  })
})
