import type { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core"

// Drizzle'in SQLite lehçesi: D1 ve libSQL istemcileri bu taban tipte buluşur.
export type WaDatabaseClient = BaseSQLiteDatabase<
  "async",
  Record<string, unknown>,
  Record<string, unknown>
>

export interface Database {
  /** Drizzle istemcisi; şema `sqlite-core` ile yazılır. */
  readonly client: WaDatabaseClient
  /** Ham SQL; migration ve test kurulumu için. */
  exec(sql: string): Promise<void>
  close(): Promise<void>
}
