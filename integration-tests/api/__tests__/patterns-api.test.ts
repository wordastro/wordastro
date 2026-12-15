import { loadPatternBlocks } from "@wa/core"
import { afterEach, expect, it, vi } from "vitest"
import {
  call,
  describeEachTarget,
  json,
  openAuthApp,
  openRegistration,
  signUp,
  type TestDb,
  testPlatform,
} from "../../helpers"

interface Envelope<T = Record<string, unknown>> {
  success: boolean
  data: T
  error?: { code: string; fields?: Record<string, string> }
}

interface PatternBody {
  id: string
  slug: string
  title: string
  synced: boolean
  content: { _type: string }[]
}

const content = (text = "Section") => [
  {
    _type: "core/paragraph",
    _key: "p1",
    _version: 1,
    attrs: { text: { spans: [{ text }] } },
  },
]

vi.setConfig({ testTimeout: 30_000 })

await describeEachTarget("patterns API", (openDb) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("creates, updates, lists and deletes synced patterns with permissions", async () => {
    db = await openDb()
    const { app } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")
    await openRegistration(db, "subscriber")
    const subscriber = await signUp(app, "reader@example.com")

    const created = await call(app, "/wa-api/patterns", {
      cookie: admin,
      body: { title: "Services section", synced: true, content: content() },
    })
    expect(created.status).toBe(201)
    const pattern = (await json<Envelope<PatternBody>>(created)).data
    expect(pattern).toMatchObject({
      title: "Services section",
      synced: true,
      slug: "services-section",
    })
    expect(pattern.content).toHaveLength(1)

    const blocks = await loadPatternBlocks(testPlatform(db).platform.db, pattern.id)
    expect(blocks?.[0]?._type).toBe("core/paragraph")

    const list = await call(app, "/wa-api/patterns", { cookie: admin })
    expect(list.status).toBe(200)
    expect((await json<Envelope<PatternBody[]>>(list)).data.map((row) => row.id)).toEqual([
      pattern.id,
    ])

    const duplicated = await call(app, `/wa-api/patterns/${pattern.id}/duplicate`, {
      cookie: admin,
      body: {},
    })
    expect(duplicated.status).toBe(201)
    const copy = (await json<Envelope<PatternBody>>(duplicated)).data
    expect(copy.title).toBe("Services section copy")
    expect(copy.slug).toBe("services-section-copy")
    expect(copy.content).toEqual(pattern.content)
    expect(copy.id).not.toBe(pattern.id)
    const deniedDuplicate = await call(app, `/wa-api/patterns/${pattern.id}/duplicate`, {
      cookie: subscriber,
      body: {},
    })
    expect(deniedDuplicate.status).toBe(403)

    const updated = await call(app, `/wa-api/patterns/${pattern.id}`, {
      method: "PATCH",
      cookie: admin,
      body: { title: "Updated section", content: content("Changed") },
    })
    expect(updated.status).toBe(200)
    const changed = (await json<Envelope<PatternBody>>(updated)).data
    expect(changed.title).toBe("Updated section")

    const forbidden = await call(app, "/wa-api/patterns", {
      cookie: subscriber,
      body: { title: "Nope", content: content() },
    })
    expect(forbidden.status).toBe(403)
    expect((await call(app, "/wa-api/patterns", { cookie: subscriber })).status).toBe(200)

    const invalid = await call(app, "/wa-api/patterns", {
      cookie: admin,
      body: { title: "Broken", content: [{ _type: "core/ref", attrs: {} }] },
    })
    expect(invalid.status).toBe(422)
    const invalidBody = await json<Envelope>(invalid)
    expect(
      Object.keys(invalidBody.error?.fields ?? {}).some((key) => key.startsWith("content")),
    ).toBe(true)

    const removed = await call(app, `/wa-api/patterns/${pattern.id}`, {
      method: "DELETE",
      cookie: admin,
    })
    expect(removed.status).toBe(200)
    expect((await call(app, `/wa-api/patterns/${pattern.id}`, { cookie: admin })).status).toBe(404)
  })
})
