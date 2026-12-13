import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { entries, migrate, options, seed } from "@wa/db"
import { afterEach, expect, it } from "vitest"
import { describeEachTarget, type TestDb } from "../../helpers"

const examplePath = fileURLToPath(
  new URL("../../../packages/db/seeds/example.json", import.meta.url),
)

await describeEachTarget("db seed", (open) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("inserts the example collection, post and option", async () => {
    db = await open()
    await migrate(db.database)
    const data = JSON.parse(readFileSync(examplePath, "utf8"))
    const result = await seed(db.database, data)
    expect(result.collections).toBe(1)
    expect(result.entries).toBe(1)
    expect(result.options).toBe(1)

    const rows = await db.database.client.select().from(entries)
    const post = rows.find((row) => row.slug === "hello-world")
    expect(post?.title).toBe("Hello world")
    expect(post?.status).toBe("published")
    expect(post?.collection).toBe("posts")
    expect(post?.content).toBe("Welcome to WordAstro.")

    const optionRows = await db.database.client.select().from(options)
    const blogname = optionRows.find((row) => row.key === "site:blogname")
    expect(blogname?.value).toBe("WordAstro")
  })
})
