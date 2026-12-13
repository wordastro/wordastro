import { describe, expect, it } from "vitest"
import { extensionOf, imageSize, mimesOf, sanitizeFilename, sniffImage } from "./media-files.ts"

const bytes = (...values: number[]) => new Uint8Array(values)
const text = (value: string) => [...value].map((char) => char.charCodeAt(0))

function png(width: number, height: number): Uint8Array {
  const out = new Uint8Array(24)
  out.set([0x89, ...text("PNG"), 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, ...text("IHDR")])
  const view = new DataView(out.buffer)
  view.setUint32(16, width)
  view.setUint32(20, height)
  return out
}

describe("media file checks", () => {
  it("sniffs images from magic bytes, not names", () => {
    expect(sniffImage(png(1, 1))).toBe("image/png")
    expect(sniffImage(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg")
    expect(sniffImage(bytes(...text("GIF89a")))).toBe("image/gif")
    expect(sniffImage(bytes(...text("RIFF"), 0, 0, 0, 0, ...text("WEBP")))).toBe("image/webp")
    expect(sniffImage(bytes(...text("<svg>")))).toBeNull()
  })

  it("reads dimensions from headers", () => {
    expect(imageSize(png(640, 480), "image/png")).toEqual({ width: 640, height: 480 })
    expect(imageSize(bytes(...text("GIF89a"), 3, 0, 2, 0), "image/gif")).toEqual({
      width: 3,
      height: 2,
    })
    const jpeg = bytes(
      0xff,
      0xd8,
      0xff,
      0xe0,
      0,
      4,
      0,
      0,
      0xff,
      0xc0,
      0,
      11,
      8,
      0,
      50,
      0,
      100,
      3,
      0,
      0,
      0,
    )
    expect(imageSize(jpeg, "image/jpeg")).toEqual({ width: 100, height: 50 })
    const lossless = new Uint8Array(30)
    lossless.set([...text("RIFF"), 0, 0, 0, 0, ...text("WEBPVP8L"), 0, 0, 0, 0, 0x2f])
    new DataView(lossless.buffer).setUint32(21, 9 | (4 << 14), true)
    expect(imageSize(lossless, "image/webp")).toEqual({ width: 10, height: 5 })
    expect(imageSize(bytes(0x89), "image/png")).toBeNull()
  })

  it("sanitizes names and lists group MIME types", () => {
    expect(sanitizeFilename("../../etc/passwd.png")).toBe("passwd.png")
    expect(sanitizeFilename("..\\..\\a b?.JPG")).toBe("a-b-.JPG")
    expect(sanitizeFilename(".htaccess")).toBe("htaccess")
    expect(sanitizeFilename("..")).toBe("file")
    expect(extensionOf("Photo.JPEG")).toBe("jpeg")
    expect(extensionOf("noext")).toBe("")
    expect(mimesOf("images")).toEqual(["image/jpeg", "image/png", "image/gif", "image/webp"])
  })
})
