export interface SqlRunResult {
  changes: number
}

/** Ham SQL yürütücüsü: node (libSQL) ve cloudflare (D1) aynı SQLite mantığını paylaşır. */
export interface SqlExecutor {
  all<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>
  run(sql: string, params?: unknown[]): Promise<SqlRunResult>
}
