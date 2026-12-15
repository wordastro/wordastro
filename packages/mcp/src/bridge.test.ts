import { describe, expect, it } from "vitest"
import { forwardLine, mcpEndpoint, parseBridgeArgs } from "./bridge.ts"

describe("MCP local bridge", () => {
  it("parses args and normalizes the endpoint URL", () => {
    expect(mcpEndpoint("https://site.test/")).toBe("https://site.test/wa-api/mcp")
    expect(mcpEndpoint("https://site.test/wa-api/mcp/")).toBe("https://site.test/wa-api/mcp")
    expect(parseBridgeArgs(["--url", "https://site.test", "--token", "wa_abc"])).toEqual({
      url: "https://site.test/wa-api/mcp",
      token: "wa_abc",
    })
    expect(() => parseBridgeArgs([])).toThrow(/Usage/)
  })

  it("returns null for 202 notifications and maps transport errors", async () => {
    const original = globalThis.fetch
    try {
      globalThis.fetch = (async () => new Response(null, { status: 202 })) as typeof fetch
      expect(
        await forwardLine({ url: "http://x/wa-api/mcp", token: "t" }, '{"jsonrpc":"2.0"}'),
      ).toBe(null)
      globalThis.fetch = (async () => {
        throw new Error("offline")
      }) as typeof fetch
      const reply = await forwardLine(
        { url: "http://x/wa-api/mcp", token: "t" },
        '{"jsonrpc":"2.0","id":7}',
      )
      expect(JSON.parse(reply ?? "{}")).toMatchObject({
        id: 7,
        error: { code: -32000, message: "offline" },
      })
    } finally {
      globalThis.fetch = original
    }
  })
})
