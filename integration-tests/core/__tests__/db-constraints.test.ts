import { collections, entries, fields, migrate, taxonomies, terms } from "@wa/db"
import { afterEach, expect, it } from "vitest"
import { describeEachTarget, type TestDb } from "../../helpers"

const now = "2026-01-01T00:00:00.000Z"

await describeEachTarget("db constraints", (open) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("rejects duplicate slugs, missing foreign keys and duplicate terms", async () => {
    db = await open()
    await migrate(db.database)
    await db.exec("PRAGMA foreign_keys = ON")
    const client = db.database.client

    await client.insert(collections).values({
      id: "col-posts",
      slug: "posts",
      label: "Posts",
      labelSingular: "Post",
      supports: [],
      source: "seed",
      createdAt: now,
      updatedAt: now,
    })

    const entry = {
      id: "entry-1",
      collection: "posts",
      slug: "duplicate",
      translationGroup: "group-1",
      createdAt: now,
      updatedAt: now,
    }
    await client.insert(entries).values(entry)
    await expect(client.insert(entries).values({ ...entry, id: "entry-2" })).rejects.toThrow()

    await expect(
      client.insert(fields).values({
        id: "field-1",
        collectionId: "missing-collection",
        slug: "price",
        label: "Price",
        type: "number",
        createdAt: now,
        updatedAt: now,
      }),
    ).rejects.toThrow()

    await client.insert(taxonomies).values({
      name: "category",
      label: "Categories",
      labelSingular: "Category",
      collections: [],
      createdAt: now,
      updatedAt: now,
    })
    const term = {
      id: "term-1",
      taxonomy: "category",
      slug: "news",
      label: "News",
      translationGroup: "term-group-1",
      createdAt: now,
      updatedAt: now,
    }
    await client.insert(terms).values(term)
    await expect(client.insert(terms).values({ ...term, id: "term-2" })).rejects.toThrow()
  })
})
