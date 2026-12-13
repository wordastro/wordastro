import { search } from "@wa/content"
import {
  createEntry,
  deleteEntryPermanently,
  publishEntry,
  type ServiceContext,
  searchEntries,
  trashEntry,
  updateEntry,
} from "@wa/core"
import { afterEach, expect, it } from "vitest"
import { describeEachTarget, type TestDb } from "../../helpers"
import { contentSetup } from "../../helpers/content"

interface EntryInput {
  title: string
  slug: string
  excerpt?: string
  locale?: string
}

async function published(admin: ServiceContext, input: EntryInput) {
  const created = await createEntry(admin, { collection: "posts", ...input })
  await publishEntry(admin, created.id)
  return created
}

await describeEachTarget("search", (open) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("finds published entries with an escaped snippet and ignores drafts", async () => {
    db = await open()
    const { admin } = await contentSetup(db)
    const created = await published(admin, {
      title: "Quokka notes",
      slug: "quokka-notes",
      excerpt: "A quokka lives on the island.",
    })
    await createEntry(admin, { collection: "posts", title: "Quokka draft", slug: "quokka-draft" })

    const results = await searchEntries(admin, { q: "quokka" })
    expect(results.map((row) => row.id)).toEqual([created.id])
    const [hit] = results
    expect(hit).toMatchObject({ collection: "posts", slug: "quokka-notes", locale: "en" })
    expect(hit?.snippet).toContain("<mark>quokka</mark>")
  })

  it("hides trashed entries and removes permanently deleted ones", async () => {
    db = await open()
    const { admin } = await contentSetup(db)
    const trashed = await published(admin, { title: "Sphinx trashed", slug: "sphinx-trashed" })
    await trashEntry(admin, trashed.id)
    expect(await searchEntries(admin, { q: "sphinx" })).toEqual([])

    const deleted = await published(admin, { title: "Sphinx deleted", slug: "sphinx-deleted" })
    await trashEntry(admin, deleted.id)
    await deleteEntryPermanently(admin, deleted.id)
    expect(await searchEntries(admin, { q: "sphinx" })).toEqual([])
  })

  it("re-indexes an updated title", async () => {
    db = await open()
    const { admin } = await contentSetup(db)
    const created = await published(admin, { title: "Originaltoken", slug: "originaltoken" })
    expect((await searchEntries(admin, { q: "originaltoken" })).map((row) => row.id)).toEqual([
      created.id,
    ])

    await updateEntry(admin, created.id, { title: "Replacedtoken" })
    expect(await searchEntries(admin, { q: "originaltoken" })).toEqual([])
    expect((await searchEntries(admin, { q: "replacedtoken" })).map((row) => row.id)).toEqual([
      created.id,
    ])
  })

  it("folds dotted and dotless i in both the index and the query", async () => {
    db = await open()
    const { admin } = await contentSetup(db)
    const created = await published(admin, {
      title: "\u0130stanbul \u0131l\u0131k",
      slug: "istanbul-ilik",
    })

    for (const query of ["istanbul", "ILIK", "ilik", "\u0130STANBUL"]) {
      expect((await searchEntries(admin, { q: query })).map((row) => row.id)).toEqual([created.id])
    }
  })

  it("never passes raw FTS syntax and tolerates symbol-only queries", async () => {
    db = await open()
    const { admin } = await contentSetup(db)
    await published(admin, { title: "Safe entry", slug: "safe-entry" })

    expect(await searchEntries(admin, { q: "" })).toEqual([])
    expect(await searchEntries(admin, { q: '"*()' })).toEqual([])
    await expect(searchEntries(admin, { q: '" NEAR( * )' })).resolves.toEqual([])
  })

  it("filters by collection and locale and caps the limit", async () => {
    db = await open()
    const { admin } = await contentSetup(db)
    const english = await published(admin, { title: "Locale alpha", slug: "locale-alpha" })
    const turkish = await published(admin, {
      title: "Locale beta",
      slug: "locale-beta",
      locale: "tr",
    })

    const turkishOnly = await searchEntries(admin, { q: "locale", locale: "tr" })
    expect(turkishOnly.map((row) => row.id)).toEqual([turkish.id])
    const englishOnly = await searchEntries(admin, {
      q: "locale",
      collection: "posts",
      locale: "en",
    })
    expect(englishOnly.map((row) => row.id)).toEqual([english.id])
    expect(await searchEntries(admin, { q: "locale", collection: "pages" })).toEqual([])
    expect(await searchEntries(admin, { q: "locale", collections: ["posts"] })).toHaveLength(2)

    await published(admin, { title: "Limit one", slug: "limit-one" })
    await published(admin, { title: "Limit two", slug: "limit-two" })
    await published(admin, { title: "Limit three", slug: "limit-three" })
    expect(await searchEntries(admin, { q: "limit", limit: 2 })).toHaveLength(2)
    await expect(searchEntries(admin, { q: "limit", limit: 51 })).rejects.toThrow()
  })

  it("is reachable through the theme content helper", async () => {
    db = await open()
    const { admin } = await contentSetup(db)
    await published(admin, { title: "Helper entry", slug: "helper-entry" })
    const results = await search("helper")
    expect(results.map((row) => row.slug)).toEqual(["helper-entry"])
  })
})
