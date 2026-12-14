// "Add menu items" panels of the Menus screen (docs/06 §6.4): Most Recent and Search per source.
import {
  listCollections,
  listEntryTable,
  listTaxonomies,
  listTerms,
  type ServiceContext,
} from "@wa/core"
import { msg } from "@wa/i18n"

export interface SourceChoice {
  ref: string
  label: string
}

export interface SourcePanel {
  /** `entry:<collection>`, `term:<taxonomy>` or `custom`. */
  key: string
  kind: "entry" | "term" | "custom"
  label: string
  choices: SourceChoice[]
  /** The search text when this panel shows search results. */
  search: string
}

const RECENT = 10
const FIRST_COLLECTIONS = ["pages", "posts"]
const FIRST_TAXONOMIES = ["category", "post_tag"]

/** Listed ones first, in that order; the rest keep their order. */
function firstOf<T>(rows: T[], key: (row: T) => string, first: string[]): T[] {
  const rank = (row: T) => {
    const at = first.indexOf(key(row))
    return at === -1 ? first.length : at
  }
  return [...rows].sort((a, b) => rank(a) - rank(b))
}

/** Every panel; `search` (`{ key, s }`) filters the one panel being searched. */
export async function sourcePanels(
  ctx: ServiceContext,
  search: { key: string; s: string },
): Promise<SourcePanel[]> {
  const textFor = (key: string) => (search.key === key ? search.s : "")
  const collections = firstOf(
    (await listCollections(ctx)).filter((row) => row.active && row.routable),
    (row) => row.slug,
    FIRST_COLLECTIONS,
  )
  const entryPanels = await Promise.all(
    collections.map(async (row): Promise<SourcePanel> => {
      const key = `entry:${row.slug}`
      const s = textFor(key)
      const page = await listEntryTable(ctx, {
        collection: row.slug,
        status: "published",
        s: s || undefined,
        perPage: RECENT,
      })
      const choices = page.items.map((item) => ({
        ref: item.id,
        label: item.title || msg("(no title)"),
      }))
      return { key, kind: "entry", label: row.label, choices, search: s }
    }),
  )
  const taxonomies = firstOf(
    (await listTaxonomies(ctx)).filter((row) => row.active && row.showUi),
    (row) => row.name,
    FIRST_TAXONOMIES,
  )
  const termPanels = await Promise.all(
    taxonomies.map(async (row): Promise<SourcePanel> => {
      const key = `term:${row.name}`
      const s = textFor(key).toLowerCase()
      const terms = (await listTerms(ctx, row.name))
        .filter((term) => !s || term.label.toLowerCase().includes(s))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, RECENT)
      const choices = terms.map((term) => ({ ref: term.id, label: term.label }))
      return { key, kind: "term", label: row.label, choices, search: textFor(key) }
    }),
  )
  const custom: SourcePanel = {
    key: "custom",
    kind: "custom",
    label: msg("Custom Links"),
    choices: [],
    search: "",
  }
  return [...entryPanels, custom, ...termPanels]
}
