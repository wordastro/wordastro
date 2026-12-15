import { afterEach, describe, expect, it, vi } from "vitest"
import type { AiChatError } from "./chat.ts"
import { mediaIdFromUrl, requestImageEdit } from "./image.ts"

afterEach(() => vi.unstubAllGlobals())

describe("AI image client", () => {
  it("extracts a library id from a media URL", () => {
    expect(mediaIdFromUrl("/wa-media/2026/12/01jbz3k4m5n6p7q8r9s0t1u2v3-Bread.png")).toBe(
      "01JBZ3K4M5N6P7Q8R9S0T1U2V3",
    )
    expect(mediaIdFromUrl("/samples/home-cover.webp")).toBeNull()
    expect(mediaIdFromUrl("/wa-media/2026/12/short-file.png")).toBeNull()
  })

  it("edits by media id and generates when the image is not from the library", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({
        success: true,
        data: { items: [{ id: "img1", url: "/wa-media/2026/12/img1-a.png", alt: "Bread" }] },
      }),
    )
    vi.stubGlobal("fetch", fetchMock)
    const edited = await requestImageEdit({
      prompt: "Make it brighter",
      mediaId: "01JBZ3K4M5N6P7Q8R9S0T1U2V3",
    })
    expect(edited).toEqual({
      id: "img1",
      url: "/wa-media/2026/12/img1-a.png",
      alt: "Bread",
    })
    const [path, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(path).toBe("/wa-api/media/01JBZ3K4M5N6P7Q8R9S0T1U2V3/edit")
    expect(JSON.parse(String(init.body))).toEqual({ prompt: "Make it brighter" })

    await requestImageEdit({ prompt: "A loaf", mediaId: null, alt: "Loaf" })
    const [generatePath, generateInit] = fetchMock.mock.calls[1] as unknown as [string, RequestInit]
    expect(generatePath).toBe("/wa-api/media/generate")
    expect(JSON.parse(String(generateInit.body))).toEqual({ prompt: "A loaf", alt: "Loaf" })
  })

  it("maps provider errors to AI chat errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          {
            success: false,
            error: { code: "AI_NOT_CONFIGURED", message: "No AI provider configured." },
          },
          { status: 503 },
        ),
      ),
    )
    await expect(requestImageEdit({ prompt: "A loaf" })).rejects.toMatchObject({
      name: "AiChatError",
      code: "AI_NOT_CONFIGURED",
    } satisfies Partial<AiChatError>)
  })
})
