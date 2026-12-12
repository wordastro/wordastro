import type { Cache, CachePutOptions } from "../types/cache.ts"
import type { SqlExecutor } from "./sql.ts"

interface CacheRow {
  value: string
  expires_at: number | null
}

const schema = [
  "CREATE TABLE IF NOT EXISTS wa_cache (key TEXT PRIMARY KEY, value TEXT NOT NULL, expires_at INTEGER)",
  "CREATE TABLE IF NOT EXISTS wa_cache_tags (tag TEXT NOT NULL, key TEXT NOT NULL, PRIMARY KEY (tag, key))",
]

/** SQLite tabanlı önbellek; etiketler ayrı tabloda tutulur. */
export function createSqliteCache(executor: SqlExecutor): Cache {
  let ready: Promise<void> | null = null

  const init = async (): Promise<void> => {
    if (!ready) {
      ready = (async () => {
        for (const statement of schema) await executor.run(statement)
      })()
    }
    await ready
  }

  return {
    async get<T>(key: string): Promise<T | null> {
      await init()
      const rows = await executor.all<CacheRow>(
        "SELECT value, expires_at FROM wa_cache WHERE key = ?",
        [key],
      )
      const row = rows[0]
      if (!row) return null
      if (row.expires_at !== null && row.expires_at <= Date.now()) {
        await executor.run("DELETE FROM wa_cache WHERE key = ?", [key])
        await executor.run("DELETE FROM wa_cache_tags WHERE key = ?", [key])
        return null
      }
      return JSON.parse(row.value) as T
    },

    async put<T>(key: string, value: T, options: CachePutOptions = {}): Promise<void> {
      await init()
      const expiresAt = options.ttlMs ? Date.now() + options.ttlMs : null
      await executor.run(
        "INSERT INTO wa_cache (key, value, expires_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, expires_at = excluded.expires_at",
        [key, JSON.stringify(value), expiresAt],
      )
      await executor.run("DELETE FROM wa_cache_tags WHERE key = ?", [key])
      for (const tag of options.tags ?? []) {
        await executor.run("INSERT OR IGNORE INTO wa_cache_tags (tag, key) VALUES (?, ?)", [
          tag,
          key,
        ])
      }
    },

    async delete(key: string): Promise<void> {
      await init()
      await executor.run("DELETE FROM wa_cache WHERE key = ?", [key])
      await executor.run("DELETE FROM wa_cache_tags WHERE key = ?", [key])
    },

    async purgeTag(tag: string): Promise<number> {
      await init()
      const rows = await executor.all<{ key: string }>(
        "SELECT key FROM wa_cache_tags WHERE tag = ?",
        [tag],
      )
      if (rows.length === 0) return 0
      for (const row of rows) {
        await executor.run("DELETE FROM wa_cache WHERE key = ?", [row.key])
      }
      await executor.run("DELETE FROM wa_cache_tags WHERE tag = ?", [tag])
      return rows.length
    },
  }
}
