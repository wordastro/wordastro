import { describe, expect, it } from "vitest"
import { safeReturn } from "./safe-return"

const base = new URL("https://wa.test/wa-admin/media/new")

describe("safeReturn", () => {
  it("accepts a same-origin path with a query", () => {
    expect(safeReturn("/a?b=1", base)).toBe("/a?b=1")
  })

  it.each(["//x", "/\\x", "https://x", "/wa-api/x", "", null])("rejects %j", (raw) => {
    expect(safeReturn(raw, base)).toBe("")
  })
})
