// Tohum yardımcıları: testler ham SQL yerine bunları çağırır. Migration'lar ve seed biçimi
// (docs/03-veri-modeli.md) gelince `seedSite()`, `createUser()` gibi yardımcılar burada büyür.
import type { Row, TestDb } from "./targets"

const IDENT = /^[a-z_][a-z0-9_]*$/i

/** Satırları tek tek, parametreli INSERT ile ekler; tablo ve sütun adları doğrulanır. */
export async function insertRows(db: TestDb, table: string, rows: Row[]): Promise<void> {
  for (const row of rows) {
    const columns = Object.keys(row)
    for (const name of [table, ...columns]) {
      if (!IDENT.test(name)) throw new Error(`geçersiz tanımlayıcı: ${name}`)
    }
    const marks = columns.map(() => "?").join(", ")
    await db.all(
      `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${marks})`,
      columns.map((column) => row[column]),
    )
  }
}
