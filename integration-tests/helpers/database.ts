import type { Database, WaDatabaseClient } from "@wa/platform"
import { drizzle } from "drizzle-orm/sqlite-proxy"

export interface SqlSource {
  all(sql: string, params?: unknown[]): Promise<Record<string, unknown>[]>
}

/** Raw engine surface before the shared `Database` contract is attached. */
export interface RawTestDb {
  exec(sql: string): Promise<void>
  execBatch(statements: string[]): Promise<void>
  all(sql: string, params?: unknown[]): Promise<Record<string, unknown>[]>
  /** Parameterized statements in one transaction (Drizzle `db.batch`). */
  batch(queries: { sql: string; params: unknown[] }[]): Promise<Record<string, unknown>[][]>
  close(): Promise<void>
}

/**
 * Wraps the raw test target in the shared platform `Database` contract so tests
 * use the same migrate/seed entry points as the app. Queries go through
 * `sqlite-proxy`, which works for both node:sqlite and Miniflare D1.
 */
type Method = "run" | "all" | "values" | "get"

function shape(rows: Record<string, unknown>[], method: Method) {
  if (method === "run") return { rows: [] }
  if (method === "get") return { rows: rows[0] ? Object.values(rows[0]) : [] }
  return { rows: rows.map((row) => Object.values(row)) }
}

export function createTestDatabase(source: RawTestDb): Database {
  const client = drizzle(
    async (query, params, method) => shape(await source.all(query, params), method),
    async (queries) => {
      const results = await source.batch(queries)
      return results.map((rows, index) => shape(rows, queries[index]?.method ?? "all"))
    },
  ) as unknown as WaDatabaseClient
  return { client, exec: source.exec, execBatch: source.execBatch, close: source.close }
}
