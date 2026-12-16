import { readFileSync } from "node:fs"
import {
  type BuiltinRole,
  createEntry,
  createTerm,
  defaultCategoryId,
  deleteTerm,
  HookEngine,
  listEntryTerms,
  listTerms,
  providerRegistryFor,
  ROLE_CAPABILITIES,
  type ServiceContext,
  ServiceError,
  setEntryTerms,
  updateEntry,
  updateTerm,
} from "@wa/core"
import {
  collections,
  DEFAULT_CATEGORY_OPTION,
  ensureCoreContent,
  migrate,
  options,
  type SeedInput,
  seed,
  taxonomies,
  terms,
} from "@wa/db"
import { eq } from "drizzle-orm"
import { afterEach, expect, it } from "vitest"
import { describeEachTarget, type TestDb, testPlatform } from "../../helpers"

const example = JSON.parse(
  readFileSync(new URL("../../../packages/db/seeds/example.json", import.meta.url), "utf8"),
) as SeedInput

async function setup(db: TestDb) {
  await migrate(db.database)
  await ensureCoreContent(db.database)
  const { platform } = testPlatform(db)
  const hooks = new HookEngine({ warn() {}, error() {} })
  const as = (id: string, role: BuiltinRole): ServiceContext => ({
    platform,
    hooks,
    providers: providerRegistryFor(platform).bind(platform).providers,
    user: { id, role, capabilities: new Set(ROLE_CAPABILITIES[role]) },
  })
  return { as, editor: as("ed", "editor"), author: as("au", "author") }
}

async function rejection(promise: Promise<unknown>): Promise<ServiceError> {
  const error = await promise.then(
    () => null,
    (reason: unknown) => reason,
  )
  if (!(error instanceof ServiceError)) throw new Error(`expected a ServiceError, got ${error}`)
  return error
}

const labels = (rows: { label: string }[]) => rows.map((row) => row.label).sort()

await describeEachTarget("taxonomy services", (open) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("bootstraps core content once, keeps user edits and takes the example seed on top", async () => {
    db = await open()
    const { editor } = await setup(db)
    const client = db.database.client
    await client.update(collections).set({ label: "Articles" }).where(eq(collections.slug, "posts"))
    const fallback = await defaultCategoryId(editor)
    if (!fallback) throw new Error("the default category is missing")
    await updateTerm(editor, fallback, { label: "General" })
    await ensureCoreContent(db.database)
    await Promise.all([ensureCoreContent(db.database), ensureCoreContent(db.database)])

    const rows = await client.select().from(collections)
    expect(rows.map((row) => row.slug).sort()).toEqual(["pages", "posts"])
    expect(rows.find((row) => row.slug === "posts")?.label).toBe("Articles")
    expect(rows.find((row) => row.slug === "pages")?.hierarchical).toBe(true)
    expect((await client.select().from(taxonomies)).map((row) => row.name).sort()).toEqual([
      "category",
      "post_tag",
    ])
    expect(labels(await client.select().from(terms))).toEqual(["General"])
    const stored = await client
      .select()
      .from(options)
      .where(eq(options.key, DEFAULT_CATEGORY_OPTION))
    expect(stored[0]?.value).toBe(fallback)

    const result = await seed(db.database, example)
    expect(result.entries).toBe(1)
    expect(await client.select().from(collections)).toHaveLength(2)
  })

  it("lets editors manage terms and authors only assign them", async () => {
    db = await open()
    const { editor, author } = await setup(db)
    const denied = await rejection(createTerm(author, "category", { slug: "news", label: "News" }))
    expect(denied.status).toBe(403)
    const news = await createTerm(editor, "category", { slug: "news", label: "News" })
    const local = await createTerm(editor, "category", {
      slug: "local",
      label: "Local",
      parentId: news.id,
    })
    expect(local.parentId).toBe(news.id)
    const cycle = await rejection(updateTerm(editor, news.id, { parentId: local.id }))
    expect(cycle.status).toBe(422)
    expect((await rejection(updateTerm(author, news.id, { label: "X" }))).status).toBe(403)
    expect((await rejection(deleteTerm(author, news.id))).status).toBe(403)
    const clash = await rejection(createTerm(editor, "category", { slug: "news", label: "Again" }))
    expect(clash.code).toBe("SLUG_CONFLICT")

    await deleteTerm(editor, news.id)
    const left = await listTerms(editor, "category")
    expect(labels(left)).toEqual(["Local", "Uncategorized"])
    expect(left.find((term) => term.id === local.id)?.parentId).toBeNull()
  })

  it("assigns and unassigns terms and keeps counts", async () => {
    db = await open()
    const { editor, author } = await setup(db)
    const red = await createTerm(editor, "post_tag", { slug: "red", label: "Red" })
    const blue = await createTerm(editor, "post_tag", { slug: "blue", label: "Blue" })
    const entry = await createEntry(author, { collection: "posts", title: "Colors" })

    await setEntryTerms(author, entry.id, "post_tag", [red.id, blue.id])
    expect(labels(await listEntryTerms(author, entry.id))).toEqual(["Blue", "Red"])
    await setEntryTerms(author, entry.id, "post_tag", [blue.id])
    expect(labels(await listEntryTerms(author, entry.id))).toEqual(["Blue"])
    const counts = Object.fromEntries(
      (await listTerms(editor, "post_tag")).map((term) => [term.slug, term.count]),
    )
    expect(counts).toEqual({ red: 0, blue: 1 })

    const unknown = await rejection(setEntryTerms(author, entry.id, "post_tag", ["nope"]))
    expect(unknown.status).toBe(422)
    const other = await createEntry(editor, { collection: "posts", title: "Not yours" })
    expect((await rejection(setEntryTerms(author, other.id, "post_tag", []))).status).toBe(403)
    const page = await createEntry(editor, { collection: "pages", title: "About" })
    expect((await rejection(setEntryTerms(editor, page.id, "post_tag", []))).status).toBe(404)
  })

  it("keeps the default category and moves orphaned entries to it", async () => {
    db = await open()
    const { editor } = await setup(db)
    const fallback = await defaultCategoryId(editor)
    if (!fallback) throw new Error("the default category is missing")
    expect((await rejection(deleteTerm(editor, fallback))).code).toBe("DEFAULT_TERM")

    const news = await createTerm(editor, "category", { slug: "news", label: "News" })
    const sport = await createTerm(editor, "category", { slug: "sport", label: "Sport" })
    const only = await createEntry(editor, { collection: "posts", title: "Only news" })
    const both = await createEntry(editor, { collection: "posts", title: "News and sport" })
    await setEntryTerms(editor, only.id, "category", [news.id])
    await setEntryTerms(editor, both.id, "category", [news.id, sport.id])

    await deleteTerm(editor, news.id)
    expect(labels(await listEntryTerms(editor, only.id))).toEqual(["Uncategorized"])
    expect(labels(await listEntryTerms(editor, both.id))).toEqual(["Sport"])
    const stored = await listTerms(editor, "category")
    expect(stored.find((term) => term.id === fallback)?.count).toBe(1)
  })

  it("answers a stale save with a version conflict and keeps the newer edit", async () => {
    db = await open()
    const { editor } = await setup(db)
    const entry = await createEntry(editor, { collection: "posts", title: "First" })
    await updateEntry(editor, entry.id, { title: "Second", version: entry.version })
    const stale = await rejection(
      updateEntry(editor, entry.id, { title: "Third", version: entry.version }),
    )
    expect(stale.code).toBe("VERSION_CONFLICT")
    const saved = await updateEntry(editor, entry.id, {
      commentStatus: "closed",
      postFormat: "aside",
      password: "secret",
    })
    expect(saved.title).toBe("Second")
    expect(saved.commentStatus).toBe("closed")
    expect(saved.postFormat).toBe("aside")
    expect(saved.hasPassword).toBe(true)
    expect(JSON.stringify(saved)).not.toContain("secret")
  })
})
