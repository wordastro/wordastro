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
  error?: { code: string; message?: string; fields?: Record<string, string> }
}

interface EntryBody {
  id: string
  version: number
  title: string | null
  content: string | null
}

interface RevisionBody {
  id: string
  kind: string
  title: string | null
  content?: string | null
  contentFormat: string
}

vi.setConfig({ testTimeout: 30_000 })

await describeEachTarget("revisions, autosave and edit locks API", (openDb) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("lists and restores revisions, autosaves separately and enforces edit locks", async () => {
    db = await openDb()
    const { app } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")
    await openRegistration(db, "editor")
    const editor = await signUp(app, "editor@example.com")
    const collection = await call(app, "/wa-api/collections", {
      cookie: admin,
      body: { slug: "posts", label: "Posts", labelSingular: "Post" },
    })
    expect(collection.status).toBe(201)

    const created = await call(app, "/wa-api/entries", {
      cookie: admin,
      body: {
        collection: "posts",
        title: "One",
        slug: "history-test",
        contentFormat: "markdown",
        content: "# One",
      },
    })
    expect(created.status).toBe(201)
    const entry = (await json<Envelope<EntryBody>>(created)).data

    const second = await call(app, `/wa-api/entries/${entry.id}`, {
      method: "PATCH",
      cookie: admin,
      body: { title: "Two", content: "# Two", version: entry.version },
    })
    expect(second.status).toBe(200)
    const two = (await json<Envelope<EntryBody>>(second)).data
    const third = await call(app, `/wa-api/entries/${entry.id}`, {
      method: "PATCH",
      cookie: admin,
      body: { title: "Three", content: "# Three", version: two.version },
    })
    expect(third.status).toBe(200)
    const three = (await json<Envelope<EntryBody>>(third)).data

    const listed = await call(app, `/wa-api/entries/${entry.id}/revisions`, { cookie: admin })
    expect(listed.status).toBe(200)
    const revisions = (await json<Envelope<RevisionBody[]>>(listed)).data
    expect(revisions.map((revision) => revision.title)).toEqual(["Three", "Two"])
    expect(revisions[1]).toMatchObject({ kind: "manual", contentFormat: "markdown" })
    const older = revisions[1]
    expect(older).toBeTruthy()
    if (!older) return

    const detail = await call(app, `/wa-api/entries/${entry.id}/revisions/${older.id}`, {
      cookie: admin,
    })
    expect(detail.status).toBe(200)
    expect((await json<Envelope<RevisionBody>>(detail)).data.content).toBe("# Two")
    const diff = await call(app, `/wa-api/entries/${entry.id}/revisions/${older.id}/diff`, {
      cookie: admin,
    })
    expect(diff.status).toBe(200)
    const diffBody = (
      await json<
        Envelope<{
          added: number
          removed: number
          lines: { kind: string; text: string }[]
        }>
      >(diff)
    ).data
    expect(diffBody).toMatchObject({ added: 1, removed: 1 })
    expect(diffBody.lines).toEqual([
      { kind: "remove", text: "# Two" },
      { kind: "add", text: "# Three" },
    ])

    const restored = await call(app, `/wa-api/entries/${entry.id}/revisions/${older.id}/restore`, {
      cookie: admin,
      body: { version: three.version },
    })
    expect(restored.status).toBe(200)
    const afterRestore = (await json<Envelope<EntryBody>>(restored)).data
    expect(afterRestore).toMatchObject({ title: "Two", content: "# Two" })
    expect(afterRestore.version).toBe(three.version + 1)
    const history = (
      await json<Envelope<RevisionBody[]>>(
        await call(app, `/wa-api/entries/${entry.id}/revisions`, { cookie: admin }),
      )
    ).data
    expect(history[0]?.kind).toBe("restore")

    const auto = await call(app, `/wa-api/entries/${entry.id}/autosave`, {
      method: "PUT",
      cookie: admin,
      body: { title: "Auto one", content: "# Auto", contentFormat: "markdown" },
    })
    expect(auto.status).toBe(200)
    const autoAgain = await call(app, `/wa-api/entries/${entry.id}/autosave`, {
      method: "PUT",
      cookie: admin,
      body: { title: "Auto two", content: "# Auto 2", contentFormat: "markdown" },
    })
    expect(autoAgain.status).toBe(200)
    const still = await call(app, `/wa-api/entries/${entry.id}`, { cookie: admin })
    expect((await json<Envelope<EntryBody>>(still)).data).toMatchObject({
      title: "Two",
      version: afterRestore.version,
    })
    const afterAuto = (
      await json<Envelope<RevisionBody[]>>(
        await call(app, `/wa-api/entries/${entry.id}/revisions`, { cookie: admin }),
      )
    ).data.filter((revision) => revision.kind === "autosave")
    expect(afterAuto).toHaveLength(1)
    expect(afterAuto[0]?.title).toBe("Auto two")

    const locked = await call(app, `/wa-api/entries/${entry.id}/lock`, {
      cookie: admin,
      body: {},
    })
    expect(locked.status).toBe(200)
    expect((await json<Envelope<{ mine: boolean }>>(locked)).data.mine).toBe(true)

    const blocked = await call(app, `/wa-api/entries/${entry.id}/lock`, {
      cookie: editor,
      body: {},
    })
    expect(blocked.status).toBe(409)
    const blockedBody = await json<Envelope>(blocked)
    expect(blockedBody.error?.code).toBe("EDIT_LOCKED")
    expect(blockedBody.error?.fields?.lockedBy).toBe("admin")

    const stolen = await call(app, `/wa-api/entries/${entry.id}/lock`, {
      cookie: editor,
      body: { steal: true },
    })
    expect(stolen.status).toBe(200)
    const blockedWrite = await call(app, `/wa-api/entries/${entry.id}`, {
      method: "PATCH",
      cookie: admin,
      body: { title: "No overwrite" },
    })
    expect(blockedWrite.status).toBe(409)
    expect((await json<Envelope>(blockedWrite)).error?.code).toBe("EDIT_LOCKED")

    const released = await call(app, `/wa-api/entries/${entry.id}/lock`, {
      method: "DELETE",
      cookie: editor,
    })
    expect(released.status).toBe(200)
    expect((await json<Envelope<{ released: boolean }>>(released)).data.released).toBe(true)
    const allowed = await call(app, `/wa-api/entries/${entry.id}`, {
      method: "PATCH",
      cookie: admin,
      body: { title: "After release" },
    })
    expect(allowed.status).toBe(200)
  })
})
