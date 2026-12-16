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
  revision: number
  widgets: WidgetBody[]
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
})
