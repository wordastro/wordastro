import type { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core"

// Drizzle SQLite dialect: D1 and libSQL clients meet on this base type.
export type WaDatabaseClient = BaseSQLiteDatabase<
  "async",
  Record<string, unknown>,
  Record<string, unknown>
>

export interface Database {
  /** Drizzle client; the schema is written with `sqlite-core`. */
  readonly client: WaDatabaseClient
  /** Raw SQL; for migrations and test setup. */
  exec(sql: string): Promise<void>
  /** Runs single statements as one atomic unit: either all apply or none do. */
  execBatch(statements: string[]): Promise<void>
  close(): Promise<void>
}
