import { afterEach, expect, it, vi } from "vitest"
import {
  call,
  describeEachTarget,
  insertRows,
  json,
  openAuthApp,
  signUp,
  type TestDb,
} from "../../helpers"

interface Envelope<T = Record<string, unknown>> {
  success: boolean
  data: T
  error?: { code: string }
}

const design = (text: string) => [
  {
    _type: "core/heading",
    _key: "hero-title",
    _version: 1,
    attrs: { level: 1, text: { spans: [{ text }] } },
  },
]

vi.setConfig({ testTimeout: 30_000 })

await describeEachTarget("site design revisions API", (openDb) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("lists home design snapshots and restores an older revision", async () => {
    db = await openDb()
    const { app } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")
    const now = new Date().toISOString()
    await insertRows(db, "theme_templates", [
      {
        id: "home-template",
        theme: "twentyfive",
        slug: "front-page",
        title: "Homepage",
        content: JSON.stringify(design("Current title")),
        status: "publish",
        source: "user",
        revision: 3,
        created_at: now,
        updated_at: now,
      },
    ])
    await insertRows(db, "theme_document_revisions", [
      {
        id: "rev-old",
        document_kind: "template",
        document_id: "home-template",
        kind: "manual",
        content: JSON.stringify(design("Older title")),
        author_id: null,
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-01T00:00:00.000Z",
      },
      {
        id: "rev-new",
        document_kind: "template",
        document_id: "home-template",
        kind: "publish",
        content: JSON.stringify(design("Current title")),
        author_id: null,
        created_at: "2026-01-02T00:00:00.000Z",
        updated_at: "2026-01-02T00:00:00.000Z",
      },
    ])
    const listed = await call(app, "/wa-api/site-design/revisions", { cookie: admin })
    expect(listed.status).toBe(200)
    const revisions = (await json<Envelope<{ id: string; summary: string }[]>>(listed)).data
    expect(revisions.map((revision) => revision.id)).toEqual(["rev-new", "rev-old"])
    expect(revisions[1]?.summary).toBe("Older title")

    const restored = await call(app, "/wa-api/site-design/revisions/rev-old/restore", {
      cookie: admin,
      body: {},
    })
    expect(restored.status, await restored.clone().text()).toBe(200)
    const result =
      await json<Envelope<{ content: { attrs: { text: { spans: { text: string }[] } } }[] }>>(
        restored,
      )
    expect(result.data.content[0]?.attrs.text.spans[0]?.text).toBe("Older title")
    const revisionsAfter = await db.all(
      "SELECT kind FROM theme_document_revisions WHERE document_id = 'home-template' ORDER BY created_at DESC",
    )
    expect(revisionsAfter[0]?.kind).toBe("restore")
    const templates = await db.all("SELECT content FROM theme_templates WHERE id = 'home-template'")
    expect(String(templates[0]?.content)).toContain("Older title")
  })

  it("keeps an autosave draft separate from the live design and clears it", async () => {
    db = await openDb()
    const { app } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")
    const now = new Date().toISOString()
    await insertRows(db, "theme_templates", [
      {
        id: "home-template",
        theme: "twentyfive",
        slug: "front-page",
        title: "Homepage",
        content: JSON.stringify(design("Live title")),
        status: "publish",
        source: "user",
        revision: 1,
        created_at: now,
        updated_at: now,
      },
    ])
    const empty = await call(app, "/wa-api/site-design/autosave", { cookie: admin })
    expect(empty.status).toBe(200)
    expect((await json<Envelope<unknown>>(empty)).data).toBeNull()

    const saved = await call(app, "/wa-api/site-design/autosave", {
      method: "PUT",
      cookie: admin,
      body: { content: design("Draft title") },
    })
    expect(saved.status, await saved.clone().text()).toBe(200)
    const draft = (await json<Envelope<{ savedAt: string }>>(saved)).data
    expect(draft.savedAt).toBeTruthy()
    const fetched = await call(app, "/wa-api/site-design/autosave", { cookie: admin })
    expect(
      (
        await json<Envelope<{ content: { attrs: { text: { spans: { text: string }[] } } }[] }>>(
          fetched,
        )
      ).data.content[0]?.attrs.text.spans[0]?.text,
    ).toBe("Draft title")
    const templates = await db.all("SELECT content FROM theme_templates WHERE id = 'home-template'")
    expect(String(templates[0]?.content)).toContain("Live title")
    expect((await db.all("SELECT id FROM theme_document_revisions")).length).toBe(0)

    const invalid = await call(app, "/wa-api/site-design/autosave", {
      method: "PUT",
      cookie: admin,
      body: { content: [{ _type: "core/missing" }] },
    })
    expect(invalid.status).toBe(422)
    const cleared = await call(app, "/wa-api/site-design/autosave", {
      method: "DELETE",
      cookie: admin,
    })
    expect(cleared.status).toBe(200)
    const after = await call(app, "/wa-api/site-design/autosave", { cookie: admin })
    expect((await json<Envelope<unknown>>(after)).data).toBeNull()
  })
})
