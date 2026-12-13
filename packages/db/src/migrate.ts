import type { Database } from "@wa/platform"
import { sqliteTable, text } from "drizzle-orm/sqlite-core"
import { type Migration, migrations } from "./migrations/index.ts"

export const MIGRATIONS_TABLE = "_wa_migrations"

const waMigrations = sqliteTable(MIGRATIONS_TABLE, {
  id: text("id").primaryKey(),
  appliedAt: text("applied_at").notNull(),
})

/**
 * Splits a migration file into single statements. SQLite drivers differ in how
 * they accept multi-statement batches, so the runner always sends one at a time.
 */
export function splitStatements(input: string): string[] {
  const statements: string[] = []
  let current = ""
  let quote: string | null = null

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index] ?? ""
    if (quote) {
      current += char
      if (char === quote) {
        if (input[index + 1] === quote) {
          current += input[index + 1] ?? ""
          index += 1
        } else {
          quote = null
        }
      }
      continue
    }
    if (char === "'" || char === '"' || char === "`") {
      quote = char
      current += char
      continue
    }
    if (char === ";") {
      pushStatement(statements, current)
      current = ""
      continue
    }
    current += char
  }
  pushStatement(statements, current)
  return statements
}

function pushStatement(target: string[], raw: string): void {
  const text = raw
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("--"))
    .join("\n")
    .trim()
  if (text.length > 0) target.push(text)
}

/**
 * Applies pending migrations in order and records each one in `_wa_migrations`.
 * Safe to call on every start; already applied files are skipped.
 *
 * Uses only `Database.exec` and the shared Drizzle client, so the same code
 * works on node SQLite, libSQL and D1.
 */
export async function migrate(db: Database): Promise<void> {
  await db.exec("PRAGMA foreign_keys = ON")
  await db.exec(
    `CREATE TABLE IF NOT EXISTS ${MIGRATIONS_TABLE} (id TEXT PRIMARY KEY NOT NULL, applied_at TEXT NOT NULL)`,
  )
  const appliedRows = await db.client.select().from(waMigrations)
  const applied = new Set(appliedRows.map((row) => row.id))

  for (const migration of ordered(migrations)) {
    if (applied.has(migration.id)) continue
    for (const statement of splitStatements(migration.sql)) {
      await db.exec(statement)
    }
    await db.client
      .insert(waMigrations)
      .values({ id: migration.id, appliedAt: new Date().toISOString() })
  }
}

function ordered(list: Migration[]): Migration[] {
  return [...list].sort((left, right) => left.id.localeCompare(right.id))
}
