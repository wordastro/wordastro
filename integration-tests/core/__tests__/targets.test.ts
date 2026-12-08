// Çift hedef düzeneğinin kendisini sınar: aynı gövde her hedefte aynı sonucu verir.
import { afterEach, expect, it } from "vitest"
import { describeEachTarget, insertRows, selectedTargets, type TestDb } from "../../helpers"

await describeEachTarget("test veritabanı", (open) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("şema kurar, tohum ekler ve geri okur", async () => {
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

  it("her açılışta boş veritabanı verir", async () => {
    db = await open()
    expect(await db.all("SELECT name FROM sqlite_master WHERE type = 'table'")).toEqual([])
  })
})

it("bilinmeyen hedef adını reddeder", () => {
  expect(selectedTargets("sqlite, d1")).toEqual(["sqlite", "d1"])
  expect(() => selectedTargets("postgres")).toThrow("bilinmeyen hedef postgres")
})
