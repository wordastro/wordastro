import { afterEach, expect, it, vi } from "vitest"
import { call, describeEachTarget, json, openAuthApp, signUp, type TestDb } from "../../helpers"

interface Envelope<T = Record<string, unknown>> {
  success: boolean
  data: T
  error?: { code: string; fields?: Record<string, string> }
}

type EntryBody = { id: string; content: unknown; version: number }

vi.setConfig({ testTimeout: 30_000 })

const heading = { _type: "core/heading", _key: "h1", attrs: { text: { spans: [{ text: "Hi" }] } } }
const chart = { _type: "acme/chart", _key: "c1", _version: 2, attrs: { series: [1, 2, 3] } }

await describeEachTarget("block content on entries", (open) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("rejects invalid blocks with a field path and keeps unknown blocks", async () => {
    db = await open()
    const { app } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")
    await call(app, "/wa-api/collections", {
      cookie: admin,
      body: { slug: "posts", label: "Posts", labelSingular: "Post" },
    })

    const invalid = await call(app, "/wa-api/entries", {
      cookie: admin,
      body: { collection: "posts", title: "Bad", content: [{ ...heading, attrs: { level: 9 } }] },
    })
    expect(invalid.status).toBe(422)
    const fields = (await json<Envelope>(invalid)).error?.fields ?? {}
    expect(Object.keys(fields)).toEqual(
      expect.arrayContaining(["content.0.attrs.level", "content.0.attrs.text"]),
    )

    const created = await call(app, "/wa-api/entries", {
      cookie: admin,
      body: { collection: "posts", title: "Blocks", content: [heading, chart] },
    })
    expect(created.status).toBe(201)
    const entry = (await json<Envelope<EntryBody>>(created)).data
    const missing = {
      _type: "core/missing",
      _key: "c1",
      _version: 1,
      attrs: { originalType: "acme/chart", original: chart },
    }
    expect(entry.content).toEqual([expect.objectContaining({ _type: "core/heading" }), missing])

    // Saving the document back unchanged keeps the unknown block intact.
    const patched = await call(app, `/wa-api/entries/${entry.id}`, {
      method: "PATCH",
      cookie: admin,
      body: { content: entry.content },
    })
    expect(patched.status).toBe(200)
    expect((await json<Envelope<EntryBody>>(patched)).data.content).toEqual(entry.content)

    const notArray = await call(app, `/wa-api/entries/${entry.id}`, {
      method: "PATCH",
      cookie: admin,
      body: { content: "plain text" },
    })
    expect(notArray.status).toBe(422)
    expect((await json<Envelope>(notArray)).error?.fields).toHaveProperty("content")

    const markdown = await call(app, "/wa-api/entries", {
      cookie: admin,
      body: { collection: "posts", title: "Md", contentFormat: "markdown", content: "# Hi" },
    })
    expect(markdown.status).toBe(201)

    // Converting an existing blocks entry to Markdown changes the stored format with the new body.
    const converted = await call(app, `/wa-api/entries/${entry.id}`, {
      method: "PATCH",
      cookie: admin,
      body: { contentFormat: "markdown", content: "## Converted\n\n- one" },
    })
    expect(converted.status).toBe(200)
    expect(
      (await json<Envelope<EntryBody & { contentFormat: string }>>(converted)).data,
    ).toMatchObject({
      contentFormat: "markdown",
      content: "## Converted\n\n- one",
    })
  })

  it("keeps Tailwind classes and drops the rest of className on save", async () => {
    db = await open()
    const { app } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")
    await call(app, "/wa-api/collections", {
      cookie: admin,
      body: { slug: "posts", label: "Posts", labelSingular: "Post" },
    })
    const paragraph = {
      _type: "core/paragraph",
      _key: "p1",
      attrs: { text: { spans: [{ text: "Hi" }] } },
      style: { spacing: { padding: { all: "13px" } } },
      className: "p-[13px] text-accent1 my-class text-accent-1 [behavior:x]",
    }
    const created = await call(app, "/wa-api/entries", {
      cookie: admin,
      body: { collection: "posts", title: "Styled", content: [paragraph] },
    })
    expect(created.status).toBe(201)
    const [block] = (await json<Envelope<EntryBody>>(created)).data.content as [typeof paragraph]
    expect(block.className).toBe("p-[13px] text-accent-1")
    expect(block.style).toEqual(paragraph.style)
  })
})
