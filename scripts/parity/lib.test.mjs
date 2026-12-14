import { readFileSync } from "node:fs"
import { PNG } from "pngjs"
import { describe, expect, it } from "vitest"
import {
  comparePng,
  credentialsFrom,
  joinUrl,
  masksFor,
  mergeScreens,
  parseReference,
  parseScreens,
} from "./lib.mjs"

function png(width, height, rgba = [255, 255, 255, 255]) {
  const image = new PNG({ width, height })
  for (let i = 0; i < image.data.length; i += 4) image.data.set(rgba, i)
  return image
}

const screen = (extra = {}) => ({
  id: "posts-list",
  waPath: "/admin/posts",
  ...extra,
})

const refScreen = (extra = {}) => ({
  id: "posts-list",
  refPath: "/admin/posts",
  ...extra,
})

describe("parseScreens", () => {
  it("returns a valid mapping", () => {
    expect(parseScreens({ screens: [screen()] }).screens).toHaveLength(1)
  })

  it("accepts the repository screens.json", () => {
    const text = readFileSync(new URL("../../e2e/parity/screens.json", import.meta.url), "utf8")
    expect(parseScreens(text).screens.length).toBeGreaterThan(0)
  })

  it("rejects duplicate ids, relative paths and bad masks", () => {
    expect(() => parseScreens({ screens: [screen(), screen()] })).toThrow("tekrar ediyor")
    expect(() => parseScreens({ screens: [screen({ waPath: "admin/posts" })] })).toThrow("waPath")
    expect(() => parseScreens({ screens: [screen({ mask: { wa: ".x" } })] })).toThrow("mask.wa")
    expect(() => parseScreens({ screens: [] })).toThrow("screens")
  })

  it("accepts actions and waitUntil, rejects malformed ones", () => {
    const actions = {
      wa: [
        { click: "button", frame: "iframe" },
        { press: "Enter" },
        { type: "Hi" },
        { move: [1, 2] },
        { wait: 200 },
        { waitFor: "main" },
      ],
    }
    expect(
      parseScreens({ screens: [screen({ actions, waitUntil: "load" })] }).screens,
    ).toHaveLength(1)
    const bad = (extra) => () => parseScreens({ screens: [screen(extra)] })
    expect(bad({ actions: { wa: {} } })).toThrow("actions.wa must be an array")
    expect(bad({ actions: { wa: [{ click: "a", press: "b" }] } })).toThrow("exactly one")
    expect(bad({ actions: { wa: [{ hover: "a" }] } })).toThrow("exactly one")
    expect(bad({ actions: { wa: [{ move: [1] }] } })).toThrow('"move"')
    expect(bad({ actions: { wa: [{ wait: 60_000 }] } })).toThrow('"wait"')
    expect(bad({ actions: { wa: [{ type: "" }] } })).toThrow('"type"')
    expect(bad({ actions: { wa: [{ press: "Enter", frame: "iframe" }] } })).toThrow("frame")
    expect(bad({ waitUntil: "idle" })).toThrow("waitUntil")
  })
})

describe("parseReference", () => {
  it("returns a valid local reference mapping", () => {
    expect(parseReference({ screens: [refScreen()] }).screens).toHaveLength(1)
  })

  it("accepts the repository reference.local.json when present", async () => {
    const { existsSync } = await import("node:fs")
    const file = new URL("../../e2e/parity/reference.local.json", import.meta.url)
    if (!existsSync(file)) return
    expect(parseReference(readFileSync(file, "utf8")).screens.length).toBeGreaterThan(0)
  })

  it("rejects duplicate ids, relative paths and bad masks", () => {
    expect(() => parseReference({ screens: [refScreen(), refScreen()] })).toThrow("tekrar ediyor")
    expect(() => parseReference({ screens: [refScreen({ refPath: "admin/posts" })] })).toThrow(
      "refPath",
    )
    expect(() => parseReference({ screens: [refScreen({ mask: { ref: ".x" } })] })).toThrow(
      "mask.ref",
    )
  })
})

describe("mergeScreens", () => {
  it("joins tracked and reference screens by id", () => {
    const merged = mergeScreens({ screens: [screen()] }, { screens: [refScreen()] })
    expect(merged).toEqual([{ id: "posts-list", refPath: "/admin/posts", waPath: "/admin/posts" }])
  })

  it("requires both sides to cover the same ids", () => {
    expect(() => mergeScreens({ screens: [screen()] }, { screens: [] })).toThrow("reference screen")
    expect(() => mergeScreens({ screens: [] }, { screens: [refScreen()] })).toThrow("fazladan")
  })
})

it("masksFor merges shared and per-screen masks", () => {
  const data = { defaults: { mask: { ref: [".notice"] } } }
  expect(masksFor(data, refScreen({ mask: { ref: [".column-date"] } }), "ref")).toEqual([
    ".notice",
    ".column-date",
  ])
  expect(masksFor(data, screen(), "wa")).toEqual([])
})

it("credentialsFrom reads only the environment and names the missing variable", () => {
  expect(credentialsFrom({ WA_USER: "u", WA_PASS: "p" }, "WA")).toEqual({ user: "u", pass: "p" })
  expect(() => credentialsFrom({ REF_USER: "u" }, "REF")).toThrow("REF_PASS")
})

it("joinUrl keeps the query string", () => {
  expect(joinUrl("http://localhost:8081", "/admin/edit?post_type=page")).toBe(
    "http://localhost:8081/admin/edit?post_type=page",
  )
})

describe("comparePng", () => {
  const white = PNG.sync.write(png(10, 10))

  it("is zero for identical images", () => {
    expect(comparePng(white, white).diffPixels).toBe(0)
  })

  it("counts different pixels", () => {
    const changed = png(10, 10)
    changed.data.set([0, 0, 0, 255], 0)
    expect(comparePng(white, PNG.sync.write(changed)).diffPixels).toBe(1)
  })

  it("counts the overflow of a size mismatch", () => {
    const result = comparePng(white, PNG.sync.write(png(10, 12)))
    expect([result.width, result.height, result.diffPixels]).toEqual([10, 12, 20])
  })
})
