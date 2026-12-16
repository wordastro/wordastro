import { afterEach, describe, expect, it, vi } from "vitest"
import { chatWithAi, parseCompletion } from "./ai.ts"
import type { ServiceContext } from "./context.ts"

const context = (secrets: Record<string, string>): ServiceContext =>
  ({
    platform: { secrets: { get: async (name: string) => secrets[name] } },
    user: { id: "u1", role: "administrator", capabilities: new Set(["ai:use"]) },
    hooks: {},
    origin: { source: "api" },
  }) as unknown as ServiceContext

afterEach(() => vi.unstubAllGlobals())

describe("AI chat provider", () => {
  it("reports the no-provider notice without a key", async () => {
    await expect(
      chatWithAi(context({}), { messages: [{ role: "user", content: "Hi" }] }),
    ).rejects.toMatchObject({ status: 503, code: "AI_NOT_CONFIGURED" })
  })

  it("calls the OpenAI-compatible endpoint and parses 9router's JSON response", async () => {
    const payload = JSON.stringify({
      model: "deepseek-v4.1-flash",
      choices: [{ message: { content: "Hello" } }],
    })
    const fetchMock = vi.fn(async () => new Response(`${payload}data: [DONE]`, { status: 200 }))
    vi.stubGlobal("fetch", fetchMock)
    const reply = await chatWithAi(context({ WA_AI_9ROUTER_KEY: "test-key" }), {
      mode: "builder",
      messages: [{ role: "user", content: "Hi" }],
    })
    expect(reply).toEqual({ message: "Hello", model: "deepseek-v4.1-flash" })
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe("http://127.0.0.1:20128/v1/chat/completions")
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer test-key")
    const body = JSON.parse(String(init.body)) as {
      model: string
      messages: { role: string; content: string }[]
    }
    expect(body.model).toBe("ocg/deepseek-v4.1-flash")
    expect(body.messages[0]).toEqual({
      role: "system",
      content: expect.stringContaining("AI website builder"),
    })
    expect(body.messages[1]).toEqual({ role: "user", content: "Hi" })
  })

  it("sends x-opencode-session only for the opencode-go provider", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ choices: [{ message: { content: "Hi" } }] }), {
          status: 200,
        }),
    )
    vi.stubGlobal("fetch", fetchMock)
    await chatWithAi(
      context({
        WA_AI_PROVIDER: "opencode-go",
        WA_AI_BASE_URL: "https://opencode.ai/inference/go/openai/v1",
        WA_AI_MODEL: "deepseek-v4.1-flash",
        WA_AI_OPENCODE_GO_KEY: "go-key",
      }),
      { messages: [{ role: "user", content: "Hi" }] },
    )
    const [, goInit] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    const goHeaders = goInit.headers as Record<string, string>
    expect(goHeaders.authorization).toBe("Bearer go-key")
    expect(goHeaders["x-opencode-session"]).toBeTruthy()
    await chatWithAi(context({ WA_AI_9ROUTER_KEY: "test-key" }), {
      messages: [{ role: "user", content: "Hi" }],
    })
    const [, routerInit] = fetchMock.mock.calls[1] as unknown as [string, RequestInit]
    expect((routerInit.headers as Record<string, string>)["x-opencode-session"]).toBeUndefined()
  })

  it("uses WA_AI_* overrides and reports provider failures", async () => {
    const urls: string[] = []
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      urls.push(String(input))
      return new Response("bad gateway", { status: 502 })
    })
    vi.stubGlobal("fetch", fetchMock)
    await expect(
      chatWithAi(
        context({
          WA_AI_PROVIDER: "custom",
          WA_AI_BASE_URL: "https://ai.example.test/v1/",
          WA_AI_MODEL: "custom-model",
          WA_AI_CUSTOM_KEY: "secret",
        }),
        { messages: [{ role: "user", content: "Hi" }] },
      ),
    ).rejects.toMatchObject({ status: 502, code: "AI_PROVIDER_ERROR" })
    expect(urls[0]).toBe("https://ai.example.test/v1/chat/completions")
  })

  it("parses plain JSON and SSE completion payloads", () => {
    expect(parseCompletion('{"choices":[{"message":{"content":"A"}}]}')).toMatchObject({
      choices: [{ message: { content: "A" } }],
    })
    expect(
      parseCompletion('data: {"choices":[{"message":{"content":"B"}}]}\n\ndata: [DONE]'),
    ).toMatchObject({ choices: [{ message: { content: "B" } }] })
    expect(parseCompletion("not json")).toBeNull()
  })

  it("includes editor facts, selection context and locale in the assistant prompt", async () => {
    let prompt = ""
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as {
        messages: { role: string; content: string }[]
      }
      prompt = body.messages[0]?.content ?? ""
      return new Response(JSON.stringify({ choices: [{ message: { content: "Reply" } }] }), {
        status: 200,
      })
    })
    vi.stubGlobal("fetch", fetchMock)
    const reply = await chatWithAi(context({ WA_AI_9ROUTER_KEY: "test-key" }), {
      mode: "assistant",
      locale: "tr",
      context: 'Selected block: core/heading "Services"',
      messages: [{ role: "user", content: "Hello" }],
    })
    expect(reply.message).toBe("Reply")
    expect(prompt).toContain("There is no Styles, Layout, or Fonts panel")
    expect(prompt).toContain('Selected block: core/heading "Services"')
    expect(prompt).toContain("Turkish")
  })
})
