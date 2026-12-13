import { describe, expect, it, vi } from "vitest"
import { createApiClient } from "./api"

describe("admin RPC client", () => {
  it("calls /wa-api with the CSRF header and same-origin credentials", async () => {
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response(JSON.stringify({ success: true, data: {} }), {
          headers: { "content-type": "application/json" },
        }),
    )
    const client = createApiClient("http://localhost/wa-api", fetchMock as typeof fetch)
    await client.options.$patch({ json: { "site:blogname": "Typed" } })

    const [url, init] = fetchMock.mock.calls[0] ?? []
    expect(String(url)).toBe("http://localhost/wa-api/options")
    expect(init?.method).toBe("PATCH")
    expect(init?.credentials).toBe("include")
    expect(new Headers(init?.headers).get("x-wa-request")).toBe("1")
  })
})
