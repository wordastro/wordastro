import { afterEach, expect, it, vi } from "vitest"
import { call, describeEachTarget, json, openAuthApp, signUp, type TestDb } from "../../helpers"

interface Envelope<T = Record<string, unknown>> {
  success: boolean
  data: T
}

vi.setConfig({ testTimeout: 30_000 })

await describeEachTarget("entry Markdown export API", (openDb) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("exports frontmatter + body and converts block entries", async () => {
    db = await openDb()
    const { app } = await openAuthApp(db)
    const admin = await signUp(app, "admin@example.com")
    const collection = await call(app, "/wa-api/collections", {
      cookie: admin,
      body: {
        slug: "posts",
        label: "Posts",
        labelSingular: "Post",
        fields: [
          { slug: "price", label: "Price", type: "number" },
          { slug: "spicy", label: "Spicy", type: "boolean" },
        ],
      },
    })
    expect(collection.status).toBe(201)
    const created = await call(app, "/wa-api/entries", {
      cookie: admin,
      body: {
        collection: "posts",
        title: "Soup",
        excerpt: "Warm bowl",
        slug: "soup",
        contentFormat: "markdown",
        content: 'Price: :field{name="price"}\n',
        data: { price: 12, spicy: true },
      },
    })
    expect(created.status).toBe(201)
    const entry = (await json<Envelope<{ id: string }>>(created)).data
    const exported = await call(app, `/wa-api/entries/${entry.id}/markdown`, { cookie: admin })
    expect(exported.status).toBe(200)
    expect(exported.headers.get("content-type")).toContain("text/markdown")
    expect(exported.headers.get("content-disposition")).toContain('filename="soup.md"')
    expect(await exported.text()).toBe(
      '---\ntitle: "Soup"\nexcerpt: "Warm bowl"\nprice: 12\nspicy: true\n---\n\nPrice: :field{name="price"}\n',
    )

    const blocks = await call(app, "/wa-api/entries", {
      cookie: admin,
      body: {
        collection: "posts",
        title: "Blocks",
        slug: "blocks",
        contentFormat: "blocks",
        content: [
          {
            _type: "core/heading",
            _key: "h1",
            _version: 1,
            attrs: { level: 2, text: { spans: [{ text: "Hello" }] } },
          },
        ],
      },
    })
    expect(blocks.status).toBe(201)
    const blockEntry = (await json<Envelope<{ id: string }>>(blocks)).data
    const converted = await call(app, `/wa-api/entries/${blockEntry.id}/markdown`, {
      cookie: admin,
    })
    expect(await converted.text()).toContain("## Hello")
  })
})
