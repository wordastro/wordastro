// Query helpers shared by the Patterns screen Astro components.
import type { BlockNode } from "@wa/blocks"

export const PARTS_FILTERS = [
  { id: "all", label: "All template parts" },
  { id: "header", label: "Header" },
  { id: "footer", label: "Footer" },
  { id: "general", label: "General" },
] as const

export interface PatternQuery {
  search: string
  category: string
  sync: string
  rawParts: string | null
  isParts: boolean
  partsFilter: string
}

export function patternsHref(
  query: PatternQuery,
  next: { cat?: string; sync?: string; s?: string; parts?: string | null },
): string {
  const params = new URLSearchParams()
  const cat = next.cat ?? query.category
  const syncValue = next.sync ?? query.sync
  const term = next.s ?? query.search
  const nextParts = next.parts === undefined ? query.rawParts : next.parts
  if (nextParts) params.set("parts", nextParts)
  if (cat && !nextParts) params.set("cat", cat)
  if (syncValue && !nextParts) params.set("sync", syncValue)
  if (term) params.set("s", term)
  const qs = params.toString()
  return `/wa-admin/appearance/patterns${qs ? `?${qs}` : ""}`
}

export const previewOf = (content: unknown): BlockNode[] =>
  Array.isArray(content) ? (content as BlockNode[]) : []
