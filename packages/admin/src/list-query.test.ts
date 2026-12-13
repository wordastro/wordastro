import { describe, expect, it } from "vitest"
import { ariaSort, listHref, readListState, sortHref } from "./list-query"

const sortable = ["date", "title"] as const

describe("list query state", () => {
  it("reads the state and falls back on bad values", () => {
    const state = readListState(
      new URLSearchParams("post_status=draft&s=+hello+&orderby=bogus&order=asc&paged=x"),
      sortable,
    )
    expect(state).toEqual({ status: "draft", s: "hello", orderby: "date", order: "asc", page: 1 })
  })

  it("builds URLs without defaults and resets the page on other changes", () => {
    const state = readListState(new URLSearchParams("s=cat&paged=3"), sortable)
    expect(listHref("/wa-admin/posts", state, { page: 4 })).toBe("/wa-admin/posts?s=cat&paged=4")
    expect(listHref("/wa-admin/posts", state, { status: "trash" })).toBe(
      "/wa-admin/posts?post_status=trash&s=cat",
    )
    expect(listHref("/wa-admin/posts", state, { s: "", page: 1 })).toBe("/wa-admin/posts")
  })

  it("flips the sort order on the active column", () => {
    const state = readListState(new URLSearchParams("orderby=title&order=asc"), sortable)
    expect(sortHref("/p", state, "title")).toBe("/p?orderby=title&order=desc")
    expect(sortHref("/p", state, "date")).toBe("/p?orderby=date&order=asc")
    expect(ariaSort(state, "title")).toBe("ascending")
    expect(ariaSort(state, "date")).toBe("none")
  })
})
