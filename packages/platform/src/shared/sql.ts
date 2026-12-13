export interface SqlRunResult {
  changes: number
}

/** Raw SQL executor: node (libSQL) and cloudflare (D1) share the same SQLite logic. */
export interface SqlExecutor {
  all<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>
  run(sql: string, params?: unknown[]): Promise<SqlRunResult>
}
