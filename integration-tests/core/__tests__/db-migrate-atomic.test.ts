import { MIGRATIONS_TABLE, type Migration, migrate, migrations } from "@wa/db"
import { afterEach, expect, it } from "vitest"
import { describeEachTarget, type TestDb } from "../../helpers"

async function hasTable(db: TestDb, name: string): Promise<boolean> {
  const rows = await db.all("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?", [
    name,
  ])
  return rows.length > 0
}

const broken: Migration = {
  id: "9000_broken",
  sql: "CREATE TABLE atomic_a (id TEXT);\nCREATE TABLE atomic_a (id TEXT);",
}
const fixed: Migration = {
  id: "9000_broken",
  sql: "CREATE TABLE atomic_a (id TEXT);\nCREATE TABLE atomic_b (id TEXT);",
}

await describeEachTarget("db migration atomicity", (open) => {
  let db: TestDb
  afterEach(() => db?.close())

  it("leaves no tables and no record when a statement fails, then a fixed run succeeds", async () => {
    db = await open()
    await expect(migrate(db.database, [broken])).rejects.toThrow()
    expect(await hasTable(db, "atomic_a")).toBe(false)
    expect(await db.all(`SELECT id FROM ${MIGRATIONS_TABLE}`)).toHaveLength(0)

    await migrate(db.database, [fixed])
    expect(await hasTable(db, "atomic_a")).toBe(true)
    expect(await hasTable(db, "atomic_b")).toBe(true)
    expect(await db.all(`SELECT id FROM ${MIGRATIONS_TABLE}`)).toEqual([{ id: "9000_broken" }])
  })

  it("records every file once when two runners start at the same time", async () => {
    db = await open()
    await Promise.all([migrate(db.database), migrate(db.database)])
    const rows = await db.all(`SELECT id, COUNT(*) AS n FROM ${MIGRATIONS_TABLE} GROUP BY id`)
    expect(rows).toHaveLength(migrations.length)
    for (const row of rows) expect(Number(row.n), String(row.id)).toBe(1)
  })

  it("applies a trigger with a multi-statement body", async () => {
    db = await open()
    const sql = [
      "CREATE TABLE trig_items (id TEXT, note TEXT);",
      "CREATE TABLE trig_log (id TEXT, note TEXT);",
      "CREATE TRIGGER trig_items_ai AFTER INSERT ON trig_items BEGIN",
      "  INSERT INTO trig_log (id, note) VALUES (new.id, 'first; -- not a comment');",
      "  INSERT INTO trig_log (id, note) VALUES (new.id, CASE WHEN new.note IS NULL THEN 'none' ELSE new.note END);",
      "END;",
    ].join("\n")
    await migrate(db.database, [{ id: "9001_trigger", sql }])
    await db.exec("INSERT INTO trig_items (id, note) VALUES ('x', NULL)")
    const rows = await db.all("SELECT note FROM trig_log ORDER BY rowid")
    expect(rows).toEqual([{ note: "first; -- not a comment" }, { note: "none" }])
  })
})
