import { describe, expect, it } from "vitest"
import { passwordProblem } from "./user-password.ts"

describe("passwordProblem", () => {
  it("rejects short, single-class and personal passwords", () => {
    expect(passwordProblem("Ab1!")).toMatch(/8 characters/)
    expect(passwordProblem("password123")).toMatch(/16 or more/)
    expect(passwordProblem("Zeynep-2026-long-pass", ["zeynep@example.com"])).toMatch(/username/)
  })

  it("rejects common passwords in any case and names used as the password", () => {
    expect(passwordProblem("Password1")).toMatch(/too common/)
    expect(passwordProblem("P@ssw0rd")).toMatch(/too common/)
    expect(passwordProblem("QWERTY123")).toBeTruthy()
    expect(passwordProblem("x.y.z.w.v.1A", ["x.y.z.w.v.1a@example.com"])).toMatch(/username/)
  })

  it("accepts long passphrases and mixed passwords", () => {
    expect(passwordProblem("correct-horse-battery")).toBeNull()
    expect(passwordProblem("Tr0ub4dor&3x")).toBeNull()
  })
})
