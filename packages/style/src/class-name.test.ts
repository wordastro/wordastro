import { beforeAll, describe, expect, it } from "vitest"
import { MALICIOUS } from "../test/malicious"
import { type ClassChecker, isSafeCandidate, validateClassName } from "./class-name"
import { loadClassChecker } from "./delta"

let checker: ClassChecker
beforeAll(async () => {
  checker = await loadClassChecker()
})

describe("validateClassName", () => {
  it("keeps Tailwind classes and drops the rest", () => {
    const result = validateClassName(
      "  text-accent-1 md:p-[13px] text-accent1 my-class [mix-blend-mode:multiply] bg-(--wa-bg)  ",
      checker,
    )
    expect(result.valid).toEqual([
      "text-accent-1",
      "md:p-[13px]",
      "[mix-blend-mode:multiply]",
      "bg-(--wa-bg)",
    ])
    expect(result.invalid).toEqual(["text-accent1", "my-class"])
  })

  it("checks arbitrary values and properties with the free-value validator", () => {
    expect(isSafeCandidate("bg-[url(/_wa/media/a_b.webp)]")).toBe(true)
    expect(isSafeCandidate("grid-cols-[repeat(3,minmax(0,1fr))]")).toBe(true)
    expect(isSafeCandidate("bg-[#fff]/50")).toBe(true)
    expect(isSafeCandidate("[behavior:x]")).toBe(false)
    expect(isSafeCandidate("bg-(--tw-shadow)")).toBe(false)
    expect(isSafeCandidate("[&>p]:p-4")).toBe(false)
  })

  it("rejects every malicious input", () => {
    const result = validateClassName(MALICIOUS.join(" "), checker)
    expect(result.valid).toEqual([])
    for (const line of MALICIOUS) expect(isSafeCandidate(line), line).toBe(false)
  })
})
