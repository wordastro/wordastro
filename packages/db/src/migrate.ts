import type { Database } from "@wa/platform"
import { eq } from "drizzle-orm"
import { sqliteTable, text } from "drizzle-orm/sqlite-core"
import { type Migration, migrations } from "./migrations/index.ts"
import { splitStatements } from "./split-statements.ts"

export { splitStatements } from "./split-statements.ts"

export const MIGRATIONS_TABLE = "_wa_migrations"

const waMigrations = sqliteTable(MIGRATIONS_TABLE, {
  id: text("id").primaryKey(),
  appliedAt: text("applied_at").notNull(),
})

/**
 * Applies pending migrations in order and records each one in `_wa_migrations`.
 * Safe to call on every start; already applied files are skipped.
 *
 * Each file runs as one atomic `execBatch` (a transaction on node SQLite, a
 * batch on D1) together with its record row, so a failing statement leaves
 * nothing behind. The record insert comes first: a concurrent runner that
 * applies the same file hits the primary key, rolls back and moves on.
 */
export async function migrate(db: Database, list: Migration[] = migrations): Promise<void> {
  await db.exec("PRAGMA foreign_keys = ON")
  await db.exec(
    `CREATE TABLE IF NOT EXISTS ${MIGRATIONS_TABLE} (id TEXT PRIMARY KEY NOT NULL, applied_at TEXT NOT NULL)`,
  )
  const appliedRows = await db.client.select().from(waMigrations)
  const applied = new Set(appliedRows.map((row) => row.id))

  for (const migration of ordered(list)) {
    if (applied.has(migration.id)) continue
    const record = `INSERT INTO ${MIGRATIONS_TABLE} (id, applied_at) VALUES (${literal(migration.id)}, ${literal(new Date().toISOString())})`
    try {
      await db.execBatch([record, ...splitStatements(migration.sql)])
    } catch (error) {
      if (!(await isRecorded(db, migration.id))) throw error
    }
  }
}

async function isRecorded(db: Database, id: string): Promise<boolean> {
  const rows = await db.client.select().from(waMigrations).where(eq(waMigrations.id, id))
  return rows.length > 0
}

function literal(value: string): string {
  return `'${value.replaceAll("'", "''")}'`
}

function ordered(list: Migration[]): Migration[] {
  return [...list].sort((left, right) => left.id.localeCompare(right.id))
}
