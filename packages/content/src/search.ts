// Public search helper for themes (docs/05 §3); reads the shared FTS5 index.
import {
  HookEngine,
  providerRegistryFor,
  type SearchResult,
  type ServiceContext,
  searchEntries,
} from "@wa/core"
import { contentPlatform } from "./runtime.ts"

export type WaSearchResult = SearchResult

export interface SearchOptions {
  collections?: string[]
  locale?: string
  limit?: number
}

/** Silence hook logging: search never runs content hooks. */
const hooks = new HookEngine({ warn() {}, error() {} })

export async function search(
  query: string,
  options: SearchOptions = {},
): Promise<WaSearchResult[]> {
  const platform = await contentPlatform()
  const ctx: ServiceContext = {
    platform,
    user: null,
    hooks,
    providers: providerRegistryFor(platform).bind(platform).providers,
  }
  return searchEntries(ctx, {
    q: query,
    collections: options.collections,
    locale: options.locale,
    limit: options.limit,
  })
}
