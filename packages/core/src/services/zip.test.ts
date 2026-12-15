import { describe, expect, it } from "vitest"
import { createZip } from "./zip.ts"

function readStoredZip(bytes: Uint8Array): Record<string, string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const files: Record<string, string> = {}
  let offset = 0
  while (offset + 30 <= bytes.length && view.getUint32(offset, true) === 0x04034b50) {
    const size = view.getUint32(offset + 18, true)
    const nameLength = view.getUint16(offset + 26, true)
    const extraLength = view.getUint16(offset + 28, true)
    const name = new TextDecoder().decode(bytes.subarray(offset + 30, offset + 30 + nameLength))
    const start = offset + 30 + nameLength + extraLength
    files[name] = new TextDecoder().decode(bytes.subarray(start, start + size))
    offset = start + size
  }
  return files
}

describe("createZip", () => {
  it("writes stored UTF-8 entries readable from local headers", () => {
    const zip = createZip([
      { name: "SKILL.md", content: "# Skill\n" },
      { name: "mcp.json", content: '{"ok":true}\n' },
    ])
    expect(zip[0]).toBe(0x50)
    expect(zip[1]).toBe(0x4b)
    expect(readStoredZip(zip)).toEqual({
      "SKILL.md": "# Skill\n",
      "mcp.json": '{"ok":true}\n',
    })
    const tail = zip.length - 22
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength)
    expect(view.getUint32(tail, true)).toBe(0x06054b50)
    expect(view.getUint16(tail + 10, true)).toBe(2)
  })
})
