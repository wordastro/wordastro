import { createClient } from "@libsql/client"
import { drizzle } from "drizzle-orm/libsql"
import type { SqlExecutor } from "../shared/sql.ts"
import type { Database, WaDatabaseClient } from "../types/database.ts"
import { createLibsqlExecutor } from "./sql-executor.ts"

export interface NodeDatabaseOptions {
  /** `file:` veya `libsql://` URL'i. */
  url: string
  authToken?: string
}

export interface NodeDatabase {
  database: Database
  sql: SqlExecutor
}

export async function openNodeDatabase(options: NodeDatabaseOptions): Promise<NodeDatabase> {
  const sqlite = createClient({ url: options.url, authToken: options.authToken })
  const client = drizzle(sqlite) as unknown as WaDatabaseClient
  return {
    sql: createLibsqlExecutor(sqlite),
    database: {
      client,
      async exec(sql: string): Promise<void> {
        for (const statement of sql.split(";")) {
          const trimmed = statement.trim()
          if (trimmed.length > 0) await sqlite.execute(trimmed)
        }
      },
      async close(): Promise<void> {
        sqlite.close()
      },
    },
  }
}
