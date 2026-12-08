// Geçici SQLite: her çağrıda tmp altında yeni dosya, close() ile silinir.
// node:sqlite Node 22.5+ içinde gelir; ek bağımlılık yok.
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import type { Row, TestDb } from "./targets"

export function tempSqlite(): TestDb {
  const dir = mkdtempSync(join(tmpdir(), "wa-it-"))
  const db = new DatabaseSync(join(dir, "test.db"))
  return {
    exec: async (sql) => {
      db.exec(sql)
    },
    all: async (sql, params = []) =>
      db.prepare(sql).all(...(params as (string | number | null)[])) as Row[],
    close: async () => {
      db.close()
      rmSync(dir, { recursive: true, force: true })
    },
  }
}
