import type { WaEntryData } from "@wa/content"
import type { Cache } from "@wa/platform"
import { describe, expect, it, vi } from "vitest"

/** Map-backed platform cache; enough for put/get of one stylesheet. */
function memoryCache(): Cache & { store: Map<string, unknown> } {
  const store = new Map<string, unknown>()
  return {
    store,
    get: async <T>(key: string) => (store.get(key) as T) ?? null,
    put: async (key, value) => void store.set(key, value),
    delete: async (key) => void store.delete(key),
    purgeTag: async () => 0,
  }
}

const paragraph = (key: string, extra: Record<string, unknown>) => ({
  _type: "core/paragraph",
  _key: key,
  attrs: { text: { spans: [{ text: "Hi" }] } },
  ...extra,
})
const content = [
  paragraph("a", { style: { spacing: { padding: { all: "13px" } }, color: { text: "accent-1" } } }),
  paragraph("b", { className: "md:mt-[7px] not-a-tailwind-class" }),
]
const data = { contentFormat: "blocks", content } as WaEntryData
/** Only "E1" is published; everything else is a draft, private or missing. */
const published = async (id: string) => (id === "E1" ? { data } : null)

/** A fresh module graph: no in-process stylesheet or compiler cache survives. */
async function freshStyle() {
  vi.resetModules()
  const style = await import("./style")
  style.useBundledStylesheets()
  return style
}

const fileOf = (url: string | null) => url?.slice("/wa-css/".length) ?? ""

describe("entry delta stylesheet", () => {
  it("serves the classes of the blocks under a stable entry + hash URL", async () => {
    const { entryStylesheet, siteBlocks, stylesheetResponse } = await freshStyle()
    const cache = memoryCache()
    const blocks = await siteBlocks(data)
    expect(blocks[1]?.className).toBe("md:mt-[7px]")
    const url = await entryStylesheet("E1", blocks, cache)
    expect(url).toMatch(/^\/wa-css\/E1\.[0-9a-f]{12}\.css$/)
    expect(await entryStylesheet("E1", [...blocks].reverse(), null)).toBe(url)

    const response = await stylesheetResponse(fileOf(url), null, published)
    expect(response.status).toBe(200)
    expect(response.headers.get("Cache-Control")).toContain("immutable")
    expect(response.headers.get("Content-Type")).toContain("text/css")
    const css = await response.text()
    expect(css).toContain("padding: 13px")
    expect(css).toContain("--color-accent-1:")
    expect(css).toContain("margin-top: 7px")
    expect(css).not.toContain("not-a-tailwind-class")
    expect([...cache.store.values()]).toEqual([css])
  })

  it("rebuilds the same stylesheet from the published entry when every cache is cold", async () => {
    const first = await freshStyle()
    const url = await first.entryStylesheet("E1", await first.siteBlocks(data), memoryCache())
    const css = await (await first.stylesheetResponse(fileOf(url), null, published)).text()

    const cold = await freshStyle()
    const cache = memoryCache()
    const response = await cold.stylesheetResponse(fileOf(url), cache, published)
    expect(response.status).toBe(200)
    expect(response.headers.get("Cache-Control")).toContain("immutable")
    expect(await response.text()).toBe(css)
    expect([...cache.store.values()]).toEqual([css])
  })

  it("404s wrong hashes, non-public entries and malformed names without compiling", async () => {
    const { entryStylesheet, siteBlocks, stylesheetResponse } = await freshStyle()
    const url = await entryStylesheet("E1", await siteBlocks(data), null)
    const hash = fileOf(url).split(".")[1] ?? ""
    const loader = vi.fn(published)
    const status = async (file: string) =>
      (await freshStyle()).stylesheetResponse(file, null, loader)

    expect((await status("E1.000000000000.css")).status).toBe(404)
    // The right hash under another (unpublished) entry id is not rebuilt from that entry.
    expect((await status(`DRAFT.${hash}.css`)).status).toBe(404)
    expect(loader).toHaveBeenLastCalledWith("DRAFT")
    loader.mockClear()
    for (const bad of ["../secret.css", `${hash}.css`, "E1.ABC.css", "E1..css"]) {
      expect((await status(bad)).status).toBe(404)
    }
    expect(loader).not.toHaveBeenCalled()
    expect(await entryStylesheet("E1", [], null)).toBeNull()
    expect((await stylesheetResponse("E1.000000000000.css", memoryCache(), published)).status).toBe(
      404,
    )
  })
})

describe("sample home design", () => {
  it("passes block validation and compiles responsive classes", async () => {
    const { createCoreRegistry, validateDocument } = await import("@wa/blocks")
    const { HOME_DESIGN_PATTERN } = await import("@wa/core")
    const { collectCandidates } = await import("@wa/style")
    const { compile, loadClassValidator } = await import("@wa/style/delta")
    const checked = validateDocument(HOME_DESIGN_PATTERN, createCoreRegistry(), {
      isValidClass: await loadClassValidator(),
    })
    expect(checked.ok).toBe(true)
    if (checked.ok) expect(checked.warnings).toEqual([])
    const candidates = collectCandidates(HOME_DESIGN_PATTERN)
    expect(candidates).toEqual(expect.arrayContaining(["sm:grid-cols-2", "md:grid-cols-3"]))
    const { css } = await compile(candidates)
    expect(css).toContain("grid-template-columns: repeat(3, minmax(0, 1fr))")
    expect(css).toContain("@media (width >= 40rem)")
  })
})

describe("markdown entries", () => {
  it("leaves rendering to Astro's Markdown pipeline", async () => {
    const { siteBlocks } = await freshStyle()
    const md = "# Title\n\nParagraph\n"
    expect(await siteBlocks({ contentFormat: "markdown", content: md } as WaEntryData)).toEqual([])
  })

  it("collects :::wa classes for the delta stylesheet only", async () => {
    const { entryStyleBlocks, siteBlocks } = await freshStyle()
    const md =
      '# Title\n\n:::wa{type="core/paragraph"}\n```json\n{"attrs":{"text":{"spans":[{"text":"Hi"}]}},"className":"mt-[9px]"}\n```\n:::\n'
    const data = { contentFormat: "markdown", content: md } as WaEntryData
    const blocks = await entryStyleBlocks(data)
    expect(blocks.map((block) => block._type)).toEqual(["core/heading", "core/paragraph"])
    expect(blocks[1]?.className).toBe("mt-[9px]")
    expect(await siteBlocks(data)).toEqual([])
  })

  it("logs and ignores an invalid :::wa payload", async () => {
    const { entryStyleBlocks } = await freshStyle()
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    const md = 'First\n\n:::wa{type="core/heading"}\n```json\n{bad\n```\n:::\n'
    expect(
      await entryStyleBlocks({ contentFormat: "markdown", content: md } as WaEntryData),
    ).toEqual([])
    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
  })
})
