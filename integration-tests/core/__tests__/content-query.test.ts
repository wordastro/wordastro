import { getPublishedEntry, getSiteSettings, getWaCollection, getWaEntry } from "@wa/content"
import { createEntry, publishEntry, type ServiceContext } from "@wa/core"
import { entries } from "@wa/db"
import { eq } from "drizzle-orm"
import { afterEach, expect, it } from "vitest"
import { describeEachTarget, type TestDb } from "../../helpers"
import { contentSetup } from "../../helpers/content"

async function post(admin: ServiceContext, slug: string, publishedAt: string, color?: string) {
  const created = await createEntry(admin, { collection: "posts", title: slug, slug })
  await publishEntry(admin, created.id)
  await admin.platform.db.client
    .update(entries)
    // The seeded collection declares no fields, so custom data is written directly.
    .set({ publishedAt, ...(color ? { data: { color } } : {}) })
    .where(eq(entries.id, created.id))
  return created
}

await describeEachTarget("content query helpers", (open) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("lists published entries with camelCase dates, urls and a collection tag", async () => {
    db = await open()
    const { admin } = await contentSetup(db)
    await createEntry(admin, { collection: "posts", title: "Draft only" })
    const result = await getWaCollection("posts")
    expect(result.error).toBeUndefined()
    expect(result.entries.map((entry) => entry.id)).toEqual(["hello-world"])
    const [first] = result.entries
    expect(first?.data.publishedAt).toBeInstanceOf(Date)
    expect(first?.data.url).toBe("/hello-world/")
    expect(result.cacheHint.tags).toEqual(["wa:collection:posts"])
    const drafts = await getWaCollection("posts", { status: "draft" })
    expect(drafts.entries.map((entry) => entry.data.title)).toEqual(["Draft only"])
  })

  it("pages by the first order key with a cursor", async () => {
    db = await open()
    const { admin } = await contentSetup(db)
    await post(admin, "march", "2026-03-01T00:00:00.000Z")
    await post(admin, "february", "2026-02-01T00:00:00.000Z")
    const orderBy = { published_at: "desc" } as const
    const first = await getWaCollection("posts", { orderBy, limit: 2 })
    expect(first.entries.map((entry) => entry.id)).toEqual(["march", "february"])
    expect(first.hasMore).toBe(true)
    const second = await getWaCollection("posts", {
      orderBy,
      limit: 2,
      cursor: first.nextCursor ?? "",
    })
    expect(second.entries.map((entry) => entry.id)).toEqual(["hello-world"])
    expect(second).toMatchObject({ hasMore: false, nextCursor: null })
    const offset = await getWaCollection("posts", { orderBy, offset: 1, limit: 1 })
    expect(offset.entries.map((entry) => entry.id)).toEqual(["february"])
  })

  it("filters by system and custom fields and reports bad queries as errors", async () => {
    db = await open()
    const { admin } = await contentSetup(db)
    await post(admin, "red-post", "2026-03-01T00:00:00.000Z", "red")
    await post(admin, "blue-post", "2026-03-02T00:00:00.000Z", "blue")
    const red = await getWaCollection("posts", { where: { color: "red" } })
    expect(red.entries.map((entry) => entry.id)).toEqual(["red-post"])
    expect(red.entries[0]?.data.color).toBe("red")
    const bySlug = await getWaCollection("posts", { where: { slug: ["blue-post", "red-post"] } })
    expect(bySlug.entries).toHaveLength(2)
    const both = await getWaCollection("posts", { cursor: "x", offset: 1 })
    expect(both.error?.message).toMatch(/cursor and offset/)
    const injected = await getWaCollection("posts", { where: { "a') or 1=1 --": 1 } })
    expect(injected.error?.message).toMatch(/Invalid where field/)
  })

  it("gets one entry by slug or id and hides drafts", async () => {
    db = await open()
    const { admin } = await contentSetup(db)
    const bySlug = await getWaEntry("posts", "hello-world")
    expect(bySlug.entry?.data.title).toBe("Hello world")
    const byId = await getWaEntry("posts", bySlug.entry?.data.id ?? "")
    expect(byId.entry?.id).toBe("hello-world")
    const draft = await createEntry(admin, { collection: "posts", title: "Hidden", slug: "hidden" })
    expect((await getWaEntry("posts", draft.slug)).entry).toBeUndefined()
    expect((await getWaEntry("pages", "hello-world")).entry).toBeUndefined()
  })

  it("gets a public entry by id only (delta CSS rebuilds)", async () => {
    db = await open()
    const { admin } = await contentSetup(db)
    const live = await post(admin, "live", "2026-03-01T00:00:00.000Z")
    expect((await getPublishedEntry(live.id))?.data.slug).toBe("live")
    const draft = await createEntry(admin, { collection: "posts", title: "Draft", slug: "draft" })
    const hidden = await createEntry(admin, {
      collection: "posts",
      title: "Private",
      slug: "private",
      status: "private",
    })
    const trashed = await post(admin, "trashed", "2026-03-02T00:00:00.000Z")
    await admin.platform.db.client
      .update(entries)
      .set({ deletedAt: "2026-03-03T00:00:00.000Z" })
      .where(eq(entries.id, trashed.id))
    for (const id of [draft.id, hidden.id, trashed.id, "missing"]) {
      expect(await getPublishedEntry(id), id).toBeNull()
    }
  })

  it("reads site settings without the prefix", async () => {
    db = await open()
    await contentSetup(db)
    expect(await getSiteSettings()).toEqual({ blogname: "WordAstro" })
  })
})
