import { afterEach, expect, it, vi } from "vitest"
import {
  call,
  describeEachTarget,
  json,
  openAuthApp,
  openRegistration,
  signUp,
  type TestDb,
} from "../../helpers"

interface Envelope<T = Record<string, unknown>> {
  success: boolean
  data: T
  error?: { code: string; fields?: Record<string, string> }
}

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

const okReply = (content: string) =>
  new Response(JSON.stringify({ model: "test-model", choices: [{ message: { content } }] }), {
    status: 200,
  })

afterEach(() => vi.unstubAllGlobals())
vi.setConfig({ testTimeout: 30_000 })

await describeEachTarget("AI builder API", (openDb) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("plans with the provider and builds a validated site design", async () => {
    db = await openDb()
    const { app } = await openAuthApp(db, { secrets: { WA_AI_9ROUTER_KEY: "test-key" } })
    const admin = await signUp(app, "admin@example.com")
    await openRegistration(db, "subscriber")
    const subscriber = await signUp(app, "reader@example.com")

    expect(
      (
        await call(app, "/wa-api/ai/builder/plan", {
          cookie: subscriber,
          body: { brief: "Bakery" },
        })
      ).status,
    ).toBe(403)
    const fetchMock = vi.fn(async () => okReply(JSON.stringify(plan)))
    vi.stubGlobal("fetch", fetchMock)
    const planned = await call(app, "/wa-api/ai/builder/plan", {
      cookie: admin,
      body: { brief: "A bakery in Telluride", locale: "en" },
    })
    expect(planned.status).toBe(200)
    const plannedBody = await json<Envelope<{ plan: typeof plan; fallback: boolean }>>(planned)
    expect(plannedBody.data.fallback).toBe(false)
    expect(plannedBody.data.plan.title).toBe("Ridge Bakery")
    expect(fetchMock).toHaveBeenCalledTimes(1)

    vi.unstubAllGlobals()
    const pagesCollection = await call(app, "/wa-api/collections", {
      cookie: admin,
      body: { slug: "pages", label: "Pages", labelSingular: "Page" },
    })
    expect(pagesCollection.status).toBe(201)
    const built = await call(app, "/wa-api/ai/builder/build", {
      cookie: admin,
      body: { brief: "A bakery in Telluride", plan },
    })
    expect(built.status).toBe(200)
    type BuiltBody = Envelope<{
      design: { content: unknown[] }
      pages: { title: string; slug: string }[]
      menu: { id: string; items: number } | null
    }>
    const result = (await json<BuiltBody>(built)).data
    expect(result.design.content.length).toBeGreaterThanOrEqual(2)
    expect(result.pages.map((page) => page.title)).toEqual(["About"])
    expect(result.menu).toMatchObject({ label: "Primary", items: 2 })
    const menuItems = await db.all("SELECT label, url FROM menu_items ORDER BY sort_order")
    expect(menuItems.map((row) => [row.label, row.url])).toEqual([
      ["Home", "/"],
      ["About", `/${result.pages[0]?.slug}/`],
    ])
    const primary = await db.all(
      "SELECT menu_id FROM menu_locations WHERE location = 'primary' AND locale = 'en'",
    )
    expect(primary[0]?.menu_id).toBe(result.menu?.id)
    const secondBuild = await call(app, "/wa-api/ai/builder/build", {
      cookie: admin,
      body: { brief: "A bakery in Telluride", plan },
    })
    expect((await json<Envelope<{ menu: unknown }>>(secondBuild)).data.menu).toBeNull()
    expect((await db.all("SELECT id FROM menus")).length).toBe(1)
    const rows = await db.all("SELECT value FROM options WHERE key = 'site:blogname'")
    expect(JSON.parse(String(rows[0]?.value))).toBe("Ridge Bakery")
    const designs = await db.all("SELECT content FROM theme_templates WHERE slug = 'front-page'")
    expect(String(designs[0]?.content)).toContain("Bread made today")
    expect(String(designs[0]?.content)).toContain("What we bake")

    const invalidMock = vi.fn(async () => okReply("not json"))
    vi.stubGlobal("fetch", invalidMock)
    const fallback = await call(app, "/wa-api/ai/builder/plan", {
      cookie: admin,
      body: { brief: "Corner coffee cart" },
    })
    expect(fallback.status).toBe(200)
    const fallbackBody = await json<Envelope<{ plan: typeof plan; fallback: boolean }>>(fallback)
    expect(fallbackBody.data.fallback).toBe(true)
    expect(fallbackBody.data.plan.title).toBe("Corner coffee cart")
    vi.unstubAllGlobals()
  })
})
