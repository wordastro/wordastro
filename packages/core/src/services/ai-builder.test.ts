import { afterEach, describe, expect, it, vi } from "vitest"
import { fallbackPlan, parsePlanJson, planSite } from "./ai-builder.ts"
import type { ServiceContext } from "./context.ts"

const context = (secrets: Record<string, string>): ServiceContext =>
  ({
    platform: { secrets: { get: async (name: string) => secrets[name] } },
    user: { id: "u1", role: "administrator", capabilities: new Set(["ai:build"]) },
    hooks: {},
    origin: { source: "api" },
  }) as unknown as ServiceContext

const plan = {
  title: "Ridge Bakery",
  tagline: "Fresh bread every morning",
  location: "Telluride",
  palette: {
    background: "#ffffff",
    text: "#1f2933",
    accent: "#b45309",
    muted: "#6b7280",
  },
  hero: { heading: "Bread made today", subheading: "Small-batch loaves and pastries." },
  sections: [
    {
      heading: "What we bake",
      body: "Daily bread and pastries.",
      items: [{ title: "Sourdough", text: "Naturally leavened." }],
    },
  ],
  pages: [{ title: "About", body: "# About\n\nOur story." }],
}

afterEach(() => vi.unstubAllGlobals())

describe("AI builder plans", () => {
  it("parses plain, fenced and wrapped JSON replies", () => {
    expect(parsePlanJson(JSON.stringify(plan))).toMatchObject({ title: "Ridge Bakery" })
    expect(parsePlanJson(`\`\`\`json\n${JSON.stringify(plan)}\n\`\`\``)).toMatchObject({
      title: "Ridge Bakery",
    })
    expect(parsePlanJson(`Here it is: ${JSON.stringify(plan)} Done.`)).toMatchObject({
      title: "Ridge Bakery",
    })
    expect(parsePlanJson("not json")).toBeNull()
  })

  it("asks the provider for a plan and validates the JSON shape", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({ choices: [{ message: { content: JSON.stringify(plan) } }] }),
          { status: 200 },
        ),
    )
    vi.stubGlobal("fetch", fetchMock)
    const result = await planSite(context({ WA_AI_9ROUTER_KEY: "test-key" }), {
      brief: "A bakery in Telluride",
      locale: "en",
    })
    expect(result.fallback).toBe(false)
    expect(result.plan.title).toBe("Ridge Bakery")
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    const body = JSON.parse(String(init.body)) as { messages: { role: string; content: string }[] }
    expect(body.messages[0]?.content).toContain("WordAstro AI website builder planner")
  })

  it("falls back to a safe plan after an invalid reply", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ choices: [{ message: { content: "not json" } }] }), {
          status: 200,
        }),
    )
    vi.stubGlobal("fetch", fetchMock)
    const result = await planSite(context({ WA_AI_9ROUTER_KEY: "test-key" }), {
      brief: "Bakery with online orders",
      locale: "tr",
    })
    expect(result.fallback).toBe(true)
    expect(result.plan.title).toBe("Bakery with online orders")
    expect(result.plan.sections[0]?.heading).toBe("What we offer")
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fallbackPlan("Bakery").palette.accent).toMatch(/^#[0-9a-f]{6}$/)
  })
})
