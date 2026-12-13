import type { Cache, CachePutOptions } from "../types/cache.ts"

interface Entry {
  value: unknown
  expiresAt: number | null
  tags: string[]
}

export interface MemoryCacheOptions {
  maxEntries?: number
  now?: () => number
}

/** LRU + TTL: the least recently used entry is evicted when capacity is full. */
export function createMemoryCache(options: MemoryCacheOptions = {}): Cache {
  const maxEntries = options.maxEntries ?? 500
  const now = options.now ?? Date.now
  const entries = new Map<string, Entry>()

  const touch = (key: string): Entry | null => {
    const entry = entries.get(key)
    if (!entry) return null
    if (entry.expiresAt !== null && entry.expiresAt <= now()) {
      entries.delete(key)
      return null
    }
    entries.delete(key)
    entries.set(key, entry)
    return entry
  }

  return {
    async get<T>(key: string): Promise<T | null> {
      const entry = touch(key)
      return entry ? (entry.value as T) : null
    },

    async put<T>(key: string, value: T, putOptions: CachePutOptions = {}): Promise<void> {
      entries.delete(key)
      entries.set(key, {
        value,
        expiresAt: putOptions.ttlMs ? now() + putOptions.ttlMs : null,
        tags: putOptions.tags ?? [],
      })
      while (entries.size > maxEntries) {
        const oldest = entries.keys().next()
        if (oldest.done) break
        entries.delete(oldest.value)
      }
    },

    async delete(key: string): Promise<void> {
      entries.delete(key)
    },

    async purgeTag(tag: string): Promise<number> {
      let removed = 0
      for (const [key, entry] of entries) {
        if (!entry.tags.includes(tag)) continue
        entries.delete(key)
        removed += 1
      }
      return removed
    },
  }
}
