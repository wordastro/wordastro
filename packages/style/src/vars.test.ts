import { describe, expect, it } from "vitest"
import { MALICIOUS } from "../test/malicious"
import { toStyleAttribute } from "./vars"

describe("toStyleAttribute", () => {
  it("assigns validated --wa-* variables", () => {
    const style = toStyleAttribute({
      "--wa-bg": ["url", "/_wa/media/2026/12/a.webp"],
      "--wa-focal": ["position", "30% 60%"],
      "--wa-dim": ["percent", "50%"],
    })
    expect(style).toBe("--wa-bg:url(/_wa/media/2026/12/a.webp);--wa-focal:30% 60%;--wa-dim:50%")
  })

  it("drops other names and unsafe values", () => {
    expect(toStyleAttribute({ color: ["color", "red"], "--x": ["color", "red"] })).toBe("")
    for (const value of MALICIOUS) {
      expect(toStyleAttribute({ "--wa-x": ["any", value], "--wa-y": ["url", value] }), value).toBe(
        "",
      )
    }
  })
})
