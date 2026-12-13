import {
  countPublishedByCollection,
  createEntry,
  listEntryTable,
  publishEntry,
  ROLE_CAPABILITIES,
  type ServiceContext,
  trashEntry,
} from "@wa/core"
import { afterEach, expect, it } from "vitest"
import { describeEachTarget, type TestDb } from "../../helpers"
import { contentSetup } from "../../helpers/content"

await describeEachTarget("entry list table", (open) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("counts entries by status, filters tabs, searches and sorts", async () => {
    db = await open()
    const { admin } = await contentSetup(db)
    // The example seed already holds one published post ("Hello world").
    const zebra = await createEntry(admin, { collection: "posts", title: "Zebra draft" })
    const apple = await createEntry(admin, { collection: "posts", title: "Apple notes" })
    await publishEntry(admin, apple.id)
    const gone = await createEntry(admin, { collection: "posts", title: "Gone soon" })
    await trashEntry(admin, gone.id)

    const all = await listEntryTable(admin, { collection: "posts" })
    expect(all.counts).toMatchObject({ all: 3, published: 2, draft: 1, trash: 1 })
    expect(all.total).toBe(3)

    const drafts = await listEntryTable(admin, { collection: "posts", status: "draft" })
    expect(drafts.items.map((item) => item.id)).toEqual([zebra.id])

    const trash = await listEntryTable(admin, { collection: "posts", status: "trash" })
    expect(trash.items.map((item) => item.id)).toEqual([gone.id])

    const found = await listEntryTable(admin, { collection: "posts", s: "zebra" })
    expect(found.items.map((item) => item.id)).toEqual([zebra.id])
    expect(found.counts.all).toBe(3)
    expect((await listEntryTable(admin, { collection: "posts", s: "!!" })).items).toEqual([])

    const byTitle = await listEntryTable(admin, {
      collection: "posts",
      orderby: "title",
      order: "asc",
    })
    expect(byTitle.items.map((item) => item.title)).toEqual([
      "Apple notes",
      "Hello world",
      "Zebra draft",
    ])

    const paged = await listEntryTable(admin, { collection: "posts", perPage: 2, page: 2 })
    expect(paged).toMatchObject({ page: 2, pages: 2, total: 3 })
    expect(paged.items).toHaveLength(1)

    expect(await countPublishedByCollection(admin)).toEqual({ posts: 2 })
  })

  it("hides other authors' drafts from a contributor's counts", async () => {
    db = await open()
    const { admin } = await contentSetup(db)
    await createEntry(admin, { collection: "posts", title: "Admin draft" })
    const contributor: ServiceContext = {
      ...admin,
      user: {
        id: "writer",
        role: "contributor",
        capabilities: new Set(ROLE_CAPABILITIES.contributor),
      },
    }
    const mine = await createEntry(contributor, { collection: "posts", title: "My draft" })
    const page = await listEntryTable(contributor, { collection: "posts", status: "draft" })
    expect(page.items.map((item) => item.id)).toEqual([mine.id])
    expect(page.counts).toMatchObject({ all: 2, published: 1, draft: 1 })
  })
})
