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

type EntryBody = { id: string; title: string; status: string; version: number; slug: string }

// scrypt password hashing on Miniflare D1 is slow when the whole suite runs in parallel.
vi.setConfig({ testTimeout: 30_000 })

await describeEachTarget("entries and collections API", (open) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("creates, reads, updates, publishes, lists and trashes an entry", async () => {
    db = await open()
    const { app } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")

    const collection = await call(app, "/wa-api/collections", {
      cookie: admin,
      body: { slug: "posts", label: "Posts", labelSingular: "Post" },
    })
    expect(collection.status).toBe(201)

    const created = await call(app, "/wa-api/entries", {
      cookie: admin,
      body: { collection: "posts", title: "Hello API" },
    })
    expect(created.status).toBe(201)
    const entry = (await json<Envelope<EntryBody>>(created)).data
    expect(entry.slug).toBe("hello-api")

    const read = await json<Envelope<EntryBody>>(
      await call(app, `/wa-api/entries/${entry.id}`, { cookie: admin }),
    )
    expect(read.data.title).toBe("Hello API")

    const patched = await call(app, `/wa-api/entries/${entry.id}`, {
      method: "PATCH",
      cookie: admin,
      body: { title: "Hello again" },
    })
    expect((await json<Envelope<EntryBody>>(patched)).data.version).toBe(2)

    const noMedia = await call(app, `/wa-api/entries/${entry.id}`, {
      method: "PATCH",
      cookie: admin,
      body: { featuredMediaId: "01MISSING" },
    })
    expect(noMedia.status).toBe(422)
    expect((await json<Envelope>(noMedia)).error?.fields?.featuredMediaId).toBeDefined()

    const published = await call(app, `/wa-api/entries/${entry.id}/publish`, {
      method: "POST",
      cookie: admin,
    })
    expect((await json<Envelope<EntryBody>>(published)).data.status).toBe("published")

    const list = await json<Envelope<{ items: EntryBody[] }>>(
      await call(app, "/wa-api/entries?collection=posts", { cookie: admin }),
    )
    expect(list.data.items.map((item) => item.id)).toEqual([entry.id])

    const clash = await call(app, "/wa-api/entries", {
      cookie: admin,
      body: { collection: "posts", slug: "hello-api" },
    })
    expect(clash.status).toBe(409)
    expect((await json<Envelope>(clash)).error?.code).toBe("SLUG_CONFLICT")

    const trashed = await call(app, `/wa-api/entries/${entry.id}`, {
      method: "DELETE",
      cookie: admin,
    })
    expect(trashed.status).toBe(200)
    expect((await call(app, `/wa-api/entries/${entry.id}`, { cookie: admin })).status).toBe(404)
  })

  it("rejects anonymous calls, bad input and another author's edit", async () => {
    db = await open()
    const { app } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")
    await call(app, "/wa-api/collections", {
      cookie: admin,
      body: { slug: "posts", label: "Posts", labelSingular: "Post" },
    })
    await openRegistration(db, "author")
    const writer = await signUp(app, "writer@example.com")
    const other = await signUp(app, "other@example.com")

    expect((await call(app, "/wa-api/entries")).status).toBe(401)
    const forbidden = await call(app, "/wa-api/collections", {
      cookie: writer,
      body: { slug: "pages", label: "Pages", labelSingular: "Page" },
    })
    expect(forbidden.status).toBe(403)

    const invalid = await call(app, "/wa-api/entries", { cookie: writer, body: { title: 1 } })
    expect(invalid.status).toBe(422)

    const created = await call(app, "/wa-api/entries", {
      cookie: writer,
      body: { collection: "posts", title: "Mine" },
    })
    const entry = (await json<Envelope<EntryBody>>(created)).data
    const denied = await call(app, `/wa-api/entries/${entry.id}`, {
      method: "PATCH",
      cookie: other,
      body: { title: "Not yours" },
    })
    expect(denied.status).toBe(403)
    expect((await json<Envelope>(denied)).error?.code).toBe("FORBIDDEN")
  })

  it("stores and validates entry SEO data", async () => {
    db = await open()
    const { app } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")
    await call(app, "/wa-api/collections", {
      cookie: admin,
      body: { slug: "posts", label: "Posts", labelSingular: "Post" },
    })
    const seo = {
      focusKeyphrase: "burrow",
      title: "%title% | Notes",
      description: "A field report.",
      canonical: "/trail-report/",
      noindex: true,
      ogTitle: "Trail report",
      ogImage: "https://example.com/card.png",
      excludeFromSitemap: true,
    }
    const created = await call(app, "/wa-api/entries", {
      cookie: admin,
      body: { collection: "posts", title: "Trail", data: { seo } },
    })
    expect(created.status, await created.clone().text()).toBe(201)
    const entry = (await json<Envelope<{ id: string }>>(created)).data
    const read = await json<Envelope<{ data: { seo: Record<string, unknown> } }>>(
      await call(app, `/wa-api/entries/${entry.id}`, { cookie: admin }),
    )
    expect(read.data.data.seo).toMatchObject({ title: "%title% | Notes", noindex: true })

    const invalid = await call(app, `/wa-api/entries/${entry.id}`, {
      method: "PATCH",
      cookie: admin,
      body: { data: { seo: { canonical: "javascript:alert(1)" } } },
    })
    expect(invalid.status).toBe(422)
    expect((await json<Envelope>(invalid)).error?.fields?.seo).toContain("canonical")

    const cleared = await call(app, `/wa-api/entries/${entry.id}`, {
      method: "PATCH",
      cookie: admin,
      body: { data: { seo: null } },
    })
    expect(cleared.status).toBe(200)
    const after = await json<Envelope<{ data: Record<string, unknown> }>>(
      await call(app, `/wa-api/entries/${entry.id}`, { cookie: admin }),
    )
    expect(after.data.data.seo ?? null).toBeNull()
  })
})
