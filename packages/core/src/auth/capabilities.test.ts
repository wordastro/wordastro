import { describe, expect, it } from "vitest"
import { can, ROLE_CAPABILITIES, scopeCapabilities } from "./capabilities.ts"

const subject = (role: keyof typeof ROLE_CAPABILITIES) => ({
  id: "u1",
  capabilities: new Set(ROLE_CAPABILITIES[role]),
})

describe("can", () => {
  it("denies an anonymous subject", () => {
    expect(can(null, "content:read")).toBe(false)
  })

  it("limits own capabilities to the subject's resources", () => {
    const contributor = subject("contributor")
    expect(can(contributor, "content:edit_own", { authorId: "u1" })).toBe(true)
    expect(can(contributor, "content:edit_own", { authorId: "u2" })).toBe(false)
    expect(can(contributor, "content:edit_others", { authorId: "u1" })).toBe(true)
    expect(can(contributor, "content:edit_others", { authorId: "u2" })).toBe(false)
  })

  it("lets an author edit only their own published content", () => {
    const author = subject("author")
    expect(can(author, "content:edit_published", { authorId: "u1" })).toBe(true)
    expect(can(author, "content:edit_published", { authorId: "u2" })).toBe(false)
    expect(can(subject("editor"), "content:edit_published", { authorId: "u2" })).toBe(true)
  })

  it("keeps administrator-only capabilities away from editors", () => {
    expect(can(subject("editor"), "settings:manage")).toBe(false)
    expect(can(subject("administrator"), "settings:manage")).toBe(true)
  })
})

describe("scopeCapabilities", () => {
  it("intersects the scope with the role", () => {
    const editorFull = scopeCapabilities(ROLE_CAPABILITIES.editor, ["full"])
    expect(editorFull.has("settings:manage")).toBe(false)
    const adminMedia = scopeCapabilities(ROLE_CAPABILITIES.administrator, ["media"])
    expect([...adminMedia].every((cap) => cap.startsWith("media:"))).toBe(true)
    expect(scopeCapabilities(ROLE_CAPABILITIES.subscriber, ["users"]).size).toBe(0)
  })
})
