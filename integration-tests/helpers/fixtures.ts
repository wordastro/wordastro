// Seed helpers: tests call these instead of writing raw SQL. Once migrations and the seed format
// (docs/03-veri-modeli.md) land, helpers such as `seedSite()` and `createUser()` grow here.
import type { Row, TestDb } from "./targets"

const IDENT = /^[a-z_][a-z0-9_]*$/i

/** Inserts rows one by one with a parameterized INSERT; table and column names are validated. */
export async function insertRows(db: TestDb, table: string, rows: Row[]): Promise<void> {
  for (const row of rows) {
    const columns = Object.keys(row)
    for (const name of [table, ...columns]) {
      if (!IDENT.test(name)) throw new Error(`invalid identifier: ${name}`)
    }
    const marks = columns.map(() => "?").join(", ")
    await db.all(
      `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${marks})`,
      columns.map((column) => row[column]),
    )
  }
}
