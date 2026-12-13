// Upload file checks (docs/06 §4): extension allow-list, image sniffing and header-only dimensions.
// SVG is not on the list: it can carry script, and sanitizing it needs a real parser.

export type MediaGroup = "images" | "audio" | "video" | "documents" | "spreadsheets" | "archives"

/** Allowed extensions; the stored MIME type comes from here (or from sniffing), never the client. */
export const MEDIA_TYPES: Record<string, { mime: string; group: MediaGroup }> = {
  jpg: { mime: "image/jpeg", group: "images" },
  jpeg: { mime: "image/jpeg", group: "images" },
  png: { mime: "image/png", group: "images" },
  gif: { mime: "image/gif", group: "images" },
  webp: { mime: "image/webp", group: "images" },
  mp3: { mime: "audio/mpeg", group: "audio" },
  m4a: { mime: "audio/mp4", group: "audio" },
  ogg: { mime: "audio/ogg", group: "audio" },
  wav: { mime: "audio/wav", group: "audio" },
  mp4: { mime: "video/mp4", group: "video" },
  webm: { mime: "video/webm", group: "video" },
  mov: { mime: "video/quicktime", group: "video" },
  pdf: { mime: "application/pdf", group: "documents" },
  txt: { mime: "text/plain", group: "documents" },
  doc: { mime: "application/msword", group: "documents" },
  docx: {
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    group: "documents",
  },
  odt: { mime: "application/vnd.oasis.opendocument.text", group: "documents" },
  csv: { mime: "text/csv", group: "spreadsheets" },
  xls: { mime: "application/vnd.ms-excel", group: "spreadsheets" },
  xlsx: {
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    group: "spreadsheets",
  },
  ods: { mime: "application/vnd.oasis.opendocument.spreadsheet", group: "spreadsheets" },
  zip: { mime: "application/zip", group: "archives" },
}

/** Distinct MIME types of one group, for list filters. */
export function mimesOf(group: MediaGroup): string[] {
  return [
    ...new Set(
      Object.values(MEDIA_TYPES)
        .filter((type) => type.group === group)
        .map((type) => type.mime),
    ),
  ]
}

/** Keeps the last path segment and only `[A-Za-z0-9_.-]`; never returns a dot file or `..`. */
export function sanitizeFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? ""
  const clean = base
    .normalize("NFKD")
    .replace(/[^\w.-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^[-.]+/, "")
    .slice(-120)
  return clean || "file"
}

export function extensionOf(filename: string): string {
  const dot = filename.lastIndexOf(".")
  return dot > 0 ? filename.slice(dot + 1).toLowerCase() : ""
}

const ascii = (bytes: Uint8Array, start: number, length: number) =>
  String.fromCharCode(...bytes.subarray(start, start + length))

/** The image MIME type from magic bytes, or null. */
export function sniffImage(bytes: Uint8Array): string | null {
  if (bytes.length >= 8 && ascii(bytes, 1, 3) === "PNG" && bytes[0] === 0x89) return "image/png"
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg"
  }
  if (bytes.length >= 6 && /^GIF8[79]a$/.test(ascii(bytes, 0, 6))) return "image/gif"
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") {
    return "image/webp"
  }
  return null
}

export interface Dimensions {
  width: number
  height: number
}

function jpegSize(bytes: Uint8Array, view: DataView): Dimensions | null {
  let offset = 2
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) return null
    const marker = bytes[offset + 1] ?? 0
    // SOF0..SOF15 carry the frame size; C4 (DHT), C8 (JPG) and CC (DAC) do not.
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: view.getUint16(offset + 5), width: view.getUint16(offset + 7) }
    }
    offset += 2 + view.getUint16(offset + 2)
  }
  return null
}

function webpSize(bytes: Uint8Array, view: DataView): Dimensions | null {
  const chunk = ascii(bytes, 12, 4)
  if (chunk === "VP8 " && bytes.length >= 30) {
    return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff }
  }
  if (chunk === "VP8L" && bytes.length >= 25) {
    const bits = view.getUint32(21, true)
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 }
  }
  if (chunk === "VP8X" && bytes.length >= 30) {
    const u24 = (at: number) =>
      (bytes[at] ?? 0) | ((bytes[at + 1] ?? 0) << 8) | ((bytes[at + 2] ?? 0) << 16)
    return { width: u24(24) + 1, height: u24(27) + 1 }
  }
  return null
}

/** Width and height from the image header (PNG, JPEG, GIF, WebP); null when unreadable. */
export function imageSize(bytes: Uint8Array, mime: string): Dimensions | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  try {
    if (mime === "image/png" && bytes.length >= 24) {
      return { width: view.getUint32(16), height: view.getUint32(20) }
    }
    if (mime === "image/gif" && bytes.length >= 10) {
      return { width: view.getUint16(6, true), height: view.getUint16(8, true) }
    }
    if (mime === "image/jpeg") return jpegSize(bytes, view)
    if (mime === "image/webp") return webpSize(bytes, view)
  } catch {
    // A truncated header reads past the end; treat it as unknown size.
  }
  return null
}
