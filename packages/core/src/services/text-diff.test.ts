import { describe, expect, it } from "vitest"
import { diffCounts, diffLines } from "./text-diff.ts"

describe("revision line diff", () => {
  it("marks equal, removed and added lines", () => {
    const lines = diffLines("# Title\nold body\nshared", "# Title\nnew body\nshared")
    expect(lines.filter((line) => line.kind === "same").map((line) => line.text)).toEqual([
      "# Title",
      "shared",
    ])
    expect(lines.find((line) => line.kind === "remove")?.text).toBe("old body")
    expect(lines.find((line) => line.kind === "add")?.text).toBe("new body")
    expect(diffCounts(lines)).toEqual({ added: 1, removed: 1 })
  })

  it("handles empty snapshots and CRLF", () => {
    expect(diffLines("", "a\r\nb").map((line) => line.kind)).toEqual(["remove", "add", "add"])
    expect(diffLines("same", "same")).toEqual([{ kind: "same", text: "same" }])
  })
})
