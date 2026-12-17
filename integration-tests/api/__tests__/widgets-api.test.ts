import { previewWidgetAreas, signPreviewToken, WIDGET_PREVIEW_CID_PREFIX } from "@wa/core"
import { nowIso, ulid, widgetAreas, widgets } from "@wa/db"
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

interface WidgetBody {
  id: string
  content: { _type: string } | null
}

interface AreaBody {
  name: string
  label: string
  width: string
  revision: number
  widgets: WidgetBody[]
}

interface PublicAreaBody {
  name: string
  label: string
  widgets: {
    id: string
    title: string | null
    html: string | null
    block: { _type: string } | null
  }[]
}

const block = (text = "Widget") => [
  {
    _type: "core/paragraph",
    _key: "p1",
    _version: 1,
    attrs: { text: { spans: [{ text }] } },
  },
]

vi.setConfig({ testTimeout: 30_000 })

await describeEachTarget("widgets API", (openDb) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("lists areas, replaces widgets with revision check and validation", async () => {
    db = await openDb()
    const { app } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")
    await openRegistration(db, "subscriber")
    const subscriber = await signUp(app, "reader@example.com")

    const list = await call(app, "/wa-api/widget-areas", { cookie: admin })
    expect(list.status).toBe(200)
    const areas = (await json<Envelope<AreaBody[]>>(list)).data
    expect(areas.map((row) => row.name)).toEqual(
      expect.arrayContaining(["sidebar", "footer", "_inactive"]),
    )
    const sidebar = areas.find((row) => row.name === "sidebar")
    expect(sidebar?.revision).toBe(1)

    const denied = await call(app, "/wa-api/widget-areas", { cookie: subscriber })
    expect(denied.status).toBe(403)

    const single = await call(app, "/wa-api/widget-areas/sidebar", { cookie: admin })
    expect(single.status).toBe(200)

    const saved = await call(app, "/wa-api/widget-areas/sidebar", {
      method: "PUT",
      cookie: admin,
      headers: { "If-Match": "1" },
      body: { widgets: block("Hello") },
    })
    expect(saved.status).toBe(200)
    const afterSave = (await json<Envelope<AreaBody>>(saved)).data
    expect(afterSave.revision).toBe(2)
    expect(afterSave.widgets).toHaveLength(1)
    expect(afterSave.widgets[0]?.content?._type).toBe("core/paragraph")
    expect(afterSave.widgets[0]?.id).not.toBe("p1")

    const stale = await call(app, "/wa-api/widget-areas/sidebar", {
      method: "PUT",
      cookie: admin,
      headers: { "If-Match": "1" },
      body: { widgets: block("Stale") },
    })
    expect(stale.status).toBe(409)
    expect((await json<Envelope>(stale)).error?.code).toBe("CONFLICT")

    const invalid = await call(app, "/wa-api/widget-areas/sidebar", {
      method: "PUT",
      cookie: admin,
      headers: { "If-Match": "2" },
      body: { widgets: { _type: "core/does-not-exist", _key: "bad", attrs: {} } },
    })
    expect(invalid.status).toBe(422)

    const invalidBlock = await call(app, "/wa-api/widget-areas/sidebar", {
      method: "PUT",
      cookie: admin,
      headers: { "If-Match": "2" },
      body: { widgets: [{ _type: "core/ref", _key: "bad", attrs: {} }] },
    })
    expect(invalidBlock.status).toBe(422)
    expect((await json<Envelope>(invalidBlock)).error?.code).toBe("VALIDATION_ERROR")

    const reloaded = await call(app, "/wa-api/widget-areas/sidebar", { cookie: admin })
    expect((await json<Envelope<AreaBody>>(reloaded)).data.widgets).toHaveLength(1)
  })

  it("moves widgets of areas the theme no longer declares to _inactive", async () => {
    db = await openDb()
    const { app } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")
    const client = db.database.client
    const now = nowIso()
    await client.insert(widgetAreas).values({
      name: "legacy",
      label: "Legacy",
      description: null,
      theme: "oldtheme",
      sortOrder: 5,
      revision: 3,
      createdAt: now,
      updatedAt: now,
    })
    await client.insert(widgets).values({
      id: ulid(),
      area: "legacy",
      sortOrder: 0,
      kind: "blocks",
      title: null,
      content: block("Old widget")[0],
      updatedBy: null,
      createdAt: now,
      updatedAt: now,
    })

    const list = await call(app, "/wa-api/widget-areas", { cookie: admin })
    expect(list.status).toBe(200)
    const areas = (await json<Envelope<AreaBody[]>>(list)).data
    expect(areas.some((row) => row.name === "legacy")).toBe(false)
    const inactive = areas.find((row) => row.name === "_inactive")
    expect(inactive?.widgets).toHaveLength(1)
    expect(inactive?.widgets[0]?.content?._type).toBe("core/paragraph")

    const missing = await call(app, "/wa-api/widget-areas/legacy", { cookie: admin })
    expect(missing.status).toBe(404)
  })

  it("saves all areas in one bulk PUT and rejects any stale area atomically", async () => {
    db = await openDb()
    const { app } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")

    const list = await call(app, "/wa-api/widget-areas", { cookie: admin })
    const areas = (await json<Envelope<AreaBody[]>>(list)).data
    const revisions = Object.fromEntries(areas.map((row) => [row.name, row.revision]))
    expect(revisions.sidebar).toBe(1)
    expect(revisions.footer).toBe(1)

    const saved = await call(app, "/wa-api/widget-areas", {
      method: "PUT",
      cookie: admin,
      body: {
        areas: { sidebar: block("Side"), footer: block("Foot") },
        revisions: { sidebar: 1, footer: 1 },
      },
    })
    expect(saved.status).toBe(200)
    const afterSave = (await json<Envelope<AreaBody[]>>(saved)).data
    expect(afterSave.find((row) => row.name === "sidebar")?.revision).toBe(2)
    expect(afterSave.find((row) => row.name === "footer")?.revision).toBe(2)
    expect(afterSave.find((row) => row.name === "sidebar")?.widgets).toHaveLength(1)
    expect(afterSave.find((row) => row.name === "footer")?.widgets).toHaveLength(1)

    const stale = await call(app, "/wa-api/widget-areas", {
      method: "PUT",
      cookie: admin,
      body: {
        areas: { sidebar: block("New side"), footer: block("New foot") },
        revisions: { sidebar: 2, footer: 1 },
      },
    })
    expect(stale.status).toBe(409)
    const staleBody = await json<Envelope>(stale)
    expect(staleBody.error?.code).toBe("CONFLICT")
    expect(staleBody.error?.fields).toEqual({ sidebar: "2", footer: "2" })

    const reloaded = await call(app, "/wa-api/widget-areas", { cookie: admin })
    const afterStale = (await json<Envelope<AreaBody[]>>(reloaded)).data
    const sidebar = afterStale.find((row) => row.name === "sidebar")
    const footer = afterStale.find((row) => row.name === "footer")
    expect(sidebar?.revision).toBe(2)
    expect(footer?.revision).toBe(2)
    expect(sidebar?.widgets[0]?.content).toMatchObject({
      attrs: { text: { spans: [{ text: "Side" }] } },
    })
    expect(footer?.widgets[0]?.content).toMatchObject({
      attrs: { text: { spans: [{ text: "Foot" }] } },
    })
  })

  it("reports theme widths for each area including _inactive", async () => {
    db = await openDb()
    const { app } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")

    const list = await call(app, "/wa-api/widget-areas", { cookie: admin })
    const areas = (await json<Envelope<AreaBody[]>>(list)).data
    expect(areas.find((row) => row.name === "sidebar")?.width).toBe("sm")
    expect(areas.find((row) => row.name === "footer")?.width).toBe("full")
    expect(areas.find((row) => row.name === "_inactive")?.width).toBe("md")

    const single = await call(app, "/wa-api/widget-areas/footer", { cookie: admin })
    expect((await json<Envelope<AreaBody>>(single)).data.width).toBe("full")
  })

  it("serves the public widget area endpoint and hides _inactive and unknown areas", async () => {
    db = await openDb()
    const { app } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")

    const saved = await call(app, "/wa-api/widget-areas/sidebar", {
      method: "PUT",
      cookie: admin,
      headers: { "If-Match": "1" },
      body: { widgets: block("Public widget") },
    })
    expect(saved.status).toBe(200)

    const publicArea = await call(
      app,
      "/wa-api/v1/public/widget-areas/sidebar?locale=en&context=single:posts:hello",
    )
    expect(publicArea.status).toBe(200)
    const body = (await json<Envelope<PublicAreaBody>>(publicArea)).data
    expect(body.name).toBe("sidebar")
    expect(body.label).toBe("Sidebar")
    expect(body.widgets).toHaveLength(1)
    expect(body.widgets[0]).toMatchObject({ title: null, html: null })
    expect(body.widgets[0]?.block?._type).toBe("core/paragraph")

    const inactive = await call(app, "/wa-api/v1/public/widget-areas/_inactive")
    expect(inactive.status).toBe(404)
    const unknown = await call(app, "/wa-api/v1/public/widget-areas/nope")
    expect(unknown.status).toBe(404)
  })

  it("creates a signed preview URL and stores unsaved areas under the token", async () => {
    db = await openDb()
    const { app, platform } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")

    const unauth = await call(app, "/wa-api/widget-areas/preview", {
      body: { areas: { sidebar: block("Preview") } },
      csrf: false,
    })
    expect(unauth.status).toBe(401)

    const created = await call(app, "/wa-api/widget-areas/preview", {
      cookie: admin,
      body: { areas: { sidebar: block("Preview one"), footer: block("Preview two") } },
    })
    expect(created.status).toBe(200)
    const data = (await json<Envelope<{ url: string }>>(created)).data
    const token = new URL(data.url, "http://localhost").searchParams.get("_preview")
    expect(token).toBeTruthy()
    const stored = await previewWidgetAreas(platform, token ?? "")
    expect(stored).not.toBeNull()
    expect(stored?.sidebar).toHaveLength(1)
    expect(stored?.sidebar?.[0]).toMatchObject({
      _type: "core/paragraph",
      attrs: { text: { spans: [{ text: "Preview one" }] } },
    })
    expect(stored?.footer).toHaveLength(1)

    // A second preview by the same user upserts the same row; the first token now reads the latest state.
    const second = await call(app, "/wa-api/widget-areas/preview", {
      cookie: admin,
      body: { areas: { sidebar: block("Preview two") } },
    })
    expect(second.status).toBe(200)
    const rows = await db.all("SELECT key FROM options WHERE key LIKE ?", ["wa:widgets_preview:%"])
    expect(rows).toHaveLength(1)
    const latest = await previewWidgetAreas(platform, token ?? "")
    expect(latest?.sidebar?.[0]).toMatchObject({
      _type: "core/paragraph",
      attrs: { text: { spans: [{ text: "Preview two" }] } },
    })

    expect(await previewWidgetAreas(platform, "not-a-token")).toBeNull()
    const expired = await signPreviewToken(
      platform,
      `${WIDGET_PREVIEW_CID_PREFIX}some-user`,
      60,
      Date.now() - 120_000,
    )
    expect(await previewWidgetAreas(platform, expired)).toBeNull()

    const invalid = await call(app, "/wa-api/widget-areas/preview", {
      cookie: admin,
      body: { areas: { sidebar: [{ _type: "core/ref", _key: "bad", attrs: {} }] } },
    })
    expect(invalid.status).toBe(422)

    const unknownArea = await call(app, "/wa-api/widget-areas/preview", {
      cookie: admin,
      body: { areas: { nope: block("Nope") } },
    })
    expect(unknownArea.status).toBe(422)
  })

  it("exposes widgets.list and widgets.set over MCP", async () => {
    db = await openDb()
    const { app } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")
    const tokenResponse = await call(app, "/wa-api/api-tokens", {
      cookie: admin,
      body: { name: "MCP", scopes: ["appearance"] },
    })
    expect(tokenResponse.status).toBe(201)
    const token = (await json<Envelope<{ token: string }>>(tokenResponse)).data.token
    const rpc = (body: Record<string, unknown>) =>
      call(app, "/wa-api/mcp", {
        headers: { authorization: `Bearer ${token}` },
        body,
      })

    const listed = await json<{
      result?: { tools?: { name: string }[] }
    }>(await rpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }))
    const names = listed.result?.tools?.map((tool) => tool.name) ?? []
    expect(names).toContain("widgets.list")
    expect(names).toContain("widgets.set")

    const updated = await json<{ result?: { content?: { text: string }[] } }>(
      await rpc({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: {
          name: "widgets.set",
          arguments: { area: "sidebar", widgets: block("Via MCP"), revision: 1 },
        },
      }),
    )
    const output = JSON.parse(updated.result?.content?.[0]?.text ?? "{}") as AreaBody
    expect(output.revision).toBe(2)
    expect(output.widgets).toHaveLength(1)

    const stale = await json<{ result?: { isError?: boolean; content?: { text: string }[] } }>(
      await rpc({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: {
          name: "widgets.set",
          arguments: { area: "sidebar", widgets: block("Stale"), revision: 1 },
        },
      }),
    )
    expect(stale.result?.isError).toBe(true)
    expect(stale.result?.content?.[0]?.text).toContain("CONFLICT")
  })
})
