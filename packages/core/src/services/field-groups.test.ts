import { describe, expect, it } from "vitest"
import { matchLocation } from "./field-groups.ts"

describe("matchLocation", () => {
  it("combines rules with AND inside a group and OR across groups", () => {
    const rules = [
      [
        { param: "postType", operator: "==" as const, value: "posts" },
        { param: "postStatus", operator: "==" as const, value: "draft" },
      ],
      [{ param: "postType", operator: "==" as const, value: "pages" }],
    ]
    expect(matchLocation(rules, { postType: "posts", postStatus: "draft" })).toBe(true)
    expect(matchLocation(rules, { postType: "posts", postStatus: "published" })).toBe(false)
    expect(matchLocation(rules, { postType: "pages" })).toBe(true)
  })

  it("supports != and array contexts and treats missing params as no match", () => {
    const rules = [[{ param: "postCategory", operator: "!=" as const, value: "news" }]]
    expect(matchLocation(rules, { postCategory: ["blog", "shop"] })).toBe(true)
    expect(matchLocation(rules, { postCategory: ["news"] })).toBe(false)
    expect(matchLocation(rules, {})).toBe(false)
    expect(matchLocation([], { postType: "posts" })).toBe(false)
  })
})
