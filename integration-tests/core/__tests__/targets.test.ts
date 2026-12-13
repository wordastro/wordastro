// Tests the dual-target harness itself: the same body yields the same result on every target.
import { afterEach, expect, it } from "vitest"
import { describeEachTarget, insertRows, selectedTargets, type TestDb } from "../../helpers"

await describeEachTarget("test database", (open) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("creates a schema, inserts a seed row and reads it back", async () => {
    db = await open()
    await db.exec(`CREATE TABLE options (name TEXT PRIMARY KEY, value TEXT NOT NULL)`)
    await insertRows(db, "options", [
      { name: "blogname", value: "WordAstro" },
      { name: "blogdescription", value: "Hono + Astro" },
    ])
    expect(await db.all("SELECT value FROM options WHERE name = ?", ["blogname"])).toEqual([
      { value: "WordAstro" },
    ])
  })

  it("gives an empty database on every open", async () => {
    db = await open()
    expect(await db.all("SELECT name FROM sqlite_master WHERE type = 'table'")).toEqual([])
  })
})

it("rejects an unknown target name", () => {
  expect(selectedTargets("sqlite, d1")).toEqual(["sqlite", "d1"])
  expect(() => selectedTargets("postgres")).toThrow("bilinmeyen hedef postgres")
})
