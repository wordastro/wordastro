import { describe, expect, it } from "vitest"
import {
  buildPermalink,
  compileRoutes,
  defaultPattern,
  matchRoute,
  structureToPattern,
} from "./permalink.ts"

const row = {
  id: "01ABC",
  slug: "hello-world",
  publishedAt: "2026-03-07T09:05:00.000Z",
  createdAt: "2026-01-01T00:00:00.000Z",
}

describe("permalinks", () => {
  it("turns structure tags into placeholders", () => {
    expect(structureToPattern("/%year%/%monthnum%/%day%/%postname%/")).toBe(
      "/{year}/{month}/{day}/{slug}/",
    )
    expect(structureToPattern("/archives/%post_id%")).toBe("/archives/{id}")
    expect(structureToPattern("")).toBeNull()
  })

  it("gives posts the site structure, pages the root and others their base", () => {
    expect(defaultPattern("posts", "/%postname%/")).toBe("/{slug}/")
    expect(defaultPattern("pages", "/%postname%/")).toBe("/{slug}")
    expect(defaultPattern("products", "/%postname%/")).toBe("/products/{slug}")
  })

  it("builds date, id, plain and trailing-slash links", () => {
    expect(buildPermalink("/{year}/{month}/{day}/{slug}/", row, true)).toBe(
      "/2026/03/07/hello-world/",
    )
    expect(buildPermalink("/archives/{id}", row, false)).toBe("/archives/01ABC")
    expect(buildPermalink(null, row, true)).toBe("/?p=01ABC")
    expect(buildPermalink("/{year}/{slug}", { ...row, publishedAt: null }, false)).toBe(
      "/2026/hello-world",
    )
  })

  it("matches the longest literal pattern first and reads tokens", () => {
    const routes = compileRoutes([
      { collection: "pages", pattern: "/{slug}" },
      { collection: "products", pattern: "/shop/item-{slug}" },
      { collection: "posts", pattern: null },
    ])
    expect(routes.map((route) => route.collection)).toEqual(["products", "pages"])
    expect(matchRoute(routes[0] as never, "/shop/item-red-shoe/")).toEqual({ slug: "red-shoe" })
    expect(matchRoute(routes[0] as never, "/shop/other")).toBeNull()
    expect(matchRoute(routes[1] as never, "/a/b")).toBeNull()
  })
})
