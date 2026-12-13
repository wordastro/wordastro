import { drizzle } from "drizzle-orm/d1"
import type { SqlExecutor } from "../shared/sql.ts"
import type { Database, WaDatabaseClient } from "../types/database.ts"

export interface CloudflareDatabase {
  database: Database
  sql: SqlExecutor
}

export function openCloudflareDatabase(d1: D1Database): CloudflareDatabase {
  const client = drizzle(d1) as unknown as WaDatabaseClient
  const sql: SqlExecutor = {
    async all<T>(statement: string, params: unknown[] = []): Promise<T[]> {
      const result = await d1
        .prepare(statement)
        .bind(...params)
        .all()
      return result.results as unknown as T[]
    },
    async run(statement: string, params: unknown[] = []): Promise<{ changes: number }> {
      const result = await d1
        .prepare(statement)
        .bind(...params)
        .run()
      return { changes: result.meta.changes ?? 0 }
    },
  }
  return {
    sql,
    database: {
      client,
      async exec(statement: string): Promise<void> {
        await d1.exec(statement.replace(/\s*\n\s*/g, " "))
      },
      async execBatch(statements: string[]): Promise<void> {
        // D1 rejects BEGIN/COMMIT; a batch runs as one implicit transaction instead.
        await d1.batch(statements.map((statement) => d1.prepare(statement)))
      },
      async close(): Promise<void> {},
    },
  }
}
