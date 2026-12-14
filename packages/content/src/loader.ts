// Astro live collection loader (docs/05 §2). Structural typing keeps Astro out of this package.
import type { CacheHint, WaEntry, WaEntryData, WaRendered } from "./entry.ts"
import { type CollectionQuery, getWaCollection, getWaEntry } from "./query.ts"

export interface WaCollectionFilter extends CollectionQuery {
  type: string
}

export interface WaEntryFilter {
  type: string
  slug?: string
  id?: string
  locale?: string
  preview?: string | null
}

export interface WaLiveLoader {
  name: string
  loadCollection(context: {
    filter?: WaCollectionFilter
  }): Promise<{ entries: WaEntry[]; cacheHint?: CacheHint } | { error: Error }>
  loadEntry(context: {
    filter: WaEntryFilter
  }): Promise<
    | { id: string; data: WaEntryData; cacheHint?: CacheHint; rendered?: WaRendered }
    | undefined
    | { error: Error }
  >
}

/** Every DB collection lives in one live collection, selected with `filter.type`. */
export function waLoader(): WaLiveLoader {
  return {
    name: "@wa/content",
    async loadCollection({ filter }) {
      if (!filter?.type) return { error: new Error("filter.type is required") }
      const { type, ...query } = filter
      const result = await getWaCollection(type, query)
      if (result.error) return { error: result.error }
      return { entries: result.entries, cacheHint: result.cacheHint }
    },
    async loadEntry({ filter }) {
      const key = filter.slug ?? filter.id
      if (!filter.type || !key)
        return { error: new Error("filter.type and slug or id are required") }
      const result = await getWaEntry(filter.type, key, filter)
      if (result.error) return { error: result.error }
      return result.entry
    },
  }
}
