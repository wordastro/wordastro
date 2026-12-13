// Temporary SQLite: a new file under tmp per call, removed by close().
// node:sqlite ships with Node 22.5+; no extra dependency.
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import type { RawTestDb } from "./database"
import type { Row } from "./targets"

export function tempSqlite(): RawTestDb {
  const dir = mkdtempSync(join(tmpdir(), "wa-it-"))
  const db = new DatabaseSync(join(dir, "test.db"))
  return {
    exec: async (sql) => {
      db.exec(sql)
    },
    execBatch: async (statements) => {
      db.exec("BEGIN IMMEDIATE")
      try {
        for (const statement of statements) db.exec(statement)
        db.exec("COMMIT")
      } catch (error) {
        db.exec("ROLLBACK")
        throw error
      }
    },
    batch: async (queries) => {
      db.exec("BEGIN IMMEDIATE")
      try {
        const results = queries.map(
          ({ sql, params }) =>
            db.prepare(sql).all(...(params as (string | number | null)[])) as Row[],
        )
        db.exec("COMMIT")
        return results
      } catch (error) {
        db.exec("ROLLBACK")
        throw error
      }
    },
    all: async (sql, params = []) =>
      db.prepare(sql).all(...(params as (string | number | null)[])) as Row[],
    close: async () => {
      db.close()
      rmSync(dir, { recursive: true, force: true })
    },
  }
}
