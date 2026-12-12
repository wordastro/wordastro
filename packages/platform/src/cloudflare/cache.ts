import type { Cache, CachePutOptions } from "../types/cache.ts"

interface CacheApiLike {
  match(request: Request): Promise<Response | undefined>
  put(request: Request, response: Response): Promise<void>
  delete(request: Request): Promise<boolean>
}

interface Envelope {
  value: unknown
  expiresAt: number | null
}

const tagKey = (tag: string): string => `__wa_tag__:${tag}`
const cacheRequest = (key: string): Request =>
  new Request(`https://wa-cache.internal/${encodeURIComponent(key)}`)

export interface CloudflareCacheOptions {
  kv?: KVNamespace
  /** Cache API varsa ikinci katman olarak kullanılır. */
  useCacheApi?: boolean
}

/** KV tabanlı önbellek; etiket → anahtar listesi KV'de tutulur. */
export function createCloudflareCache(options: CloudflareCacheOptions): Cache {
  const requireKv = (): KVNamespace => {
    if (!options.kv) throw new Error("KV binding yok")
    return options.kv
  }
  const cacheApi = (): CacheApiLike | null => {
    if (!options.useCacheApi) return null
    const storage = (globalThis as { caches?: { default?: CacheApiLike } }).caches
    return storage?.default ?? null
  }

  return {
    async get<T>(key: string): Promise<T | null> {
      const raw = await requireKv().get(key, "text")
      if (raw) {
        const envelope = JSON.parse(raw) as Envelope
        if (envelope.expiresAt === null || envelope.expiresAt > Date.now()) {
          return envelope.value as T
        }
        await requireKv().delete(key)
        return null
      }
      const api = cacheApi()
      if (api) {
        const hit = await api.match(cacheRequest(key))
        if (hit) {
          const envelope = (await hit.json()) as Envelope
          if (envelope.expiresAt === null || envelope.expiresAt > Date.now()) {
            return envelope.value as T
          }
        }
      }
      return null
    },

    async put<T>(key: string, value: T, putOptions: CachePutOptions = {}): Promise<void> {
      const kv = requireKv()
      const envelope: Envelope = {
        value,
        expiresAt: putOptions.ttlMs ? Date.now() + putOptions.ttlMs : null,
      }
      const body = JSON.stringify(envelope)
      const ttlSeconds = putOptions.ttlMs
        ? Math.max(60, Math.ceil(putOptions.ttlMs / 1000))
        : undefined
      await kv.put(key, body, ttlSeconds ? { expirationTtl: ttlSeconds } : undefined)
      for (const tag of putOptions.tags ?? []) {
        const keys = await readTagKeys(kv, tag)
        if (!keys.includes(key)) {
          keys.push(key)
          await kv.put(tagKey(tag), JSON.stringify(keys))
        }
      }
      const api = cacheApi()
      if (api) await api.put(cacheRequest(key), new Response(body))
    },

    async delete(key: string): Promise<void> {
      await requireKv().delete(key)
      const api = cacheApi()
      if (api) await api.delete(cacheRequest(key))
    },

    async purgeTag(tag: string): Promise<number> {
      const kv = requireKv()
      const keys = await readTagKeys(kv, tag)
      for (const key of keys) await kv.delete(key)
      await kv.delete(tagKey(tag))
      return keys.length
    },
  }
}

async function readTagKeys(kv: KVNamespace, tag: string): Promise<string[]> {
  const raw = await kv.get(tagKey(tag), "text")
  if (!raw) return []
  try {
    return JSON.parse(raw) as string[]
  } catch {
    return []
  }
}
