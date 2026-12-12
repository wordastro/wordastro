import type { Client, InValue } from "@libsql/client"
import type { SqlExecutor } from "../shared/sql.ts"

export function createLibsqlExecutor(client: Client): SqlExecutor {
  return {
    async all<T>(sql: string, params: unknown[] = []): Promise<T[]> {
      const result = await client.execute({ sql, args: params as InValue[] })
      return result.rows as unknown as T[]
    },
    async run(sql: string, params: unknown[] = []): Promise<{ changes: number }> {
      const result = await client.execute({ sql, args: params as InValue[] })
      return { changes: Number(result.rowsAffected) }
    },
  }
}
