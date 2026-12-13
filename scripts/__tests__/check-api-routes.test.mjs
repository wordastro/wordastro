import { describe, expect, it } from "vitest"
import { findUnguarded } from "../check-api-routes.mjs"

const route = (path, name, isMiddleware = false, method = "GET") => ({
  path,
  method,
  name,
  isMiddleware,
})

describe("findUnguarded", () => {
  it("accepts a handler behind an auth middleware on the same method and path", () => {
    const routes = [route("/wa-api/me", "authGuard", true), route("/wa-api/me", "[handler]")]
    expect(findUnguarded(routes, [])).toEqual([])
  })

  it("flags a handler whose auth middleware sits on another method", () => {
    const routes = [
      route("/wa-api/items", "authGuard", true, "GET"),
      route("/wa-api/items", "[handler]", false, "POST"),
    ]
    expect(findUnguarded(routes, [])).toHaveLength(1)
  })

  it("accepts listed public routes", () => {
    expect(findUnguarded([route("/wa-api/health", "[handler]")], ["/wa-api/health"])).toEqual([])
  })
})
