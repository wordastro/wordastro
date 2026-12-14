// Categories/Tags screens (docs/06 §3.3): add form, terms list table and term edit page.
import { readListState } from "@wa/admin/list-query"
import type { ListColumn, ListRow } from "@wa/admin/list-types"
import {
  createTerm,
  defaultCategoryId,
  deleteTerm,
  getTaxonomy,
  getTerm,
  listTerms,
  ServiceError,
  slugify,
  updateTerm,
} from "@wa/core"
import type { Taxonomy, Term } from "@wa/db"
import { i18nOf, msg } from "@wa/i18n"
import type { AstroGlobal } from "astro"
import { type AdminContext, requireAdmin } from "./admin"
import { indent, termTree } from "./term-tree"

export type Notice = { kind: "success" | "error"; message: string } | null

export const TERM_COLUMNS: ListColumn[] = [
  { key: "name", label: msg("Name") },
  { key: "description", label: msg("Description") },
  { key: "slug", label: msg("Slug") },
  { key: "count", label: msg("Count") },
]

interface Base {
  admin: AdminContext
  taxonomy: Taxonomy
  path: string
  terms: Term[]
  defaultId: string | null
  notice: Notice
}

export interface TaxonomyScreen extends Base {
  state: ReturnType<typeof readListState>
  rows: ListRow[]
}

export interface TermEditScreen extends Base {
  term: Term
}

const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim()

/** Term input from the add/edit form; the slug falls back to the name. */
function termInput(form: FormData, taxonomy: Taxonomy) {
  const label = field(form, "name")
  return {
    label,
    slug: slugify(field(form, "slug") || label),
    description: field(form, "description") || null,
    ...(taxonomy.hierarchical ? { parentId: field(form, "parent") || null } : {}),
  }
}

function errorNotice(Astro: AstroGlobal, error: unknown): Notice {
  if (!(error instanceof ServiceError)) throw error
  Astro.response.status = error.status
  const { t } = i18nOf(Astro.locals)
  const fields = Object.values(error.fields ?? {}).map((text) => t(text))
  const detail = fields.length ? `: ${fields.join(" ")}` : ""
  return { kind: "error", message: `${t(error.message)}${detail}` }
}

async function base(Astro: AstroGlobal, name: string): Promise<Omit<Base, "notice"> | Response> {
  const admin = await requireAdmin(Astro, "taxonomies:manage")
  if (admin instanceof Response) return admin
  const taxonomy = await getTaxonomy(admin.ctx, name).catch(() => null)
  if (!taxonomy) return new Response(null, { status: 404 })
  return {
    admin,
    taxonomy,
    path: `/wa-admin/taxonomy/${name}`,
    terms: await listTerms(admin.ctx, name),
    defaultId: name === "category" ? await defaultCategoryId(admin.ctx) : null,
  }
}

/** Deletes terms of this taxonomy only. */
async function deleteTerms(admin: AdminContext, taxonomy: string, ids: string[]) {
  if (ids.length === 0 || ids.length > 100) {
    throw new ServiceError(422, "VALIDATION_ERROR", msg("Select between 1 and 100 items"))
  }
  for (const id of ids) {
    if ((await getTerm(admin.ctx, id)).taxonomy !== taxonomy)
      throw new ServiceError(404, "NOT_FOUND", msg("Term not found"))
    await deleteTerm(admin.ctx, id)
  }
}

export async function loadTaxonomyScreen(
  Astro: AstroGlobal,
  name: string,
): Promise<TaxonomyScreen | Response> {
  const loaded = await base(Astro, name)
  if (loaded instanceof Response) return loaded
  const { admin, taxonomy, path } = loaded
  let notice: Notice = null
  if (Astro.request.method === "POST") {
    const form = await Astro.request.formData()
    try {
      if (form.get("do") === "add") {
        await createTerm(admin.ctx, name, termInput(form, taxonomy))
        return Astro.redirect(`${path}?added=1`, 303)
      }
      const [rowAction, rowId] = field(form, "row_action").split(":")
      if ((rowAction || field(form, "action")) !== "delete") {
        throw new ServiceError(422, "VALIDATION_ERROR", msg("Choose a bulk action"))
      }
      const ids = rowAction ? [rowId ?? ""] : form.getAll("ids").map(String)
      await deleteTerms(admin, name, ids)
      return Astro.redirect(`${path}?deleted=${ids.length}`, 303)
    } catch (error) {
      notice = errorNotice(Astro, error)
    }
  }
  const params = Astro.url.searchParams
  const deleted = Number(params.get("deleted"))
  const { t } = admin.i18n
  if (!notice && params.get("added") === "1") {
    notice = { kind: "success", message: t("{name} added.", { name: t(taxonomy.labelSingular) }) }
  }
  if (!notice && deleted > 0) {
    const message = t("{count, plural, one {# item deleted.} other {# items deleted.}}", {
      count: deleted,
    })
    notice = { kind: "success", message }
  }

  const state = readListState(params, [])
  const query = state.s.toLowerCase()
  const shown = query
    ? loaded.terms.filter((term) => `${term.label} ${term.slug}`.toLowerCase().includes(query))
    : loaded.terms
  const rows: ListRow[] = termTree(shown).map(({ term, depth }) => ({
    id: term.id,
    title: `${indent(depth)}${term.label}`,
    href: `${path}/${term.id}`,
    cells: { description: term.description ?? "", slug: term.slug, count: String(term.count) },
    actions: [
      { label: msg("Edit"), href: `${path}/${term.id}` },
      ...(term.id === loaded.defaultId
        ? []
        : [{ label: msg("Delete"), submit: `delete:${term.id}`, destructive: true }]),
    ],
  }))
  return { ...loaded, notice, state, rows }
}

export async function loadTermEditScreen(
  Astro: AstroGlobal,
  name: string,
  termId: string,
): Promise<TermEditScreen | Response> {
  const loaded = await base(Astro, name)
  if (loaded instanceof Response) return loaded
  const { admin, taxonomy, path } = loaded
  const term = loaded.terms.find((candidate) => candidate.id === termId)
  if (!term) return new Response(null, { status: 404 })
  let notice: Notice = null
  if (Astro.request.method === "POST") {
    const form = await Astro.request.formData()
    try {
      if (form.get("do") === "delete") {
        await deleteTerms(admin, name, [term.id])
        return Astro.redirect(`${path}?deleted=1`, 303)
      }
      await updateTerm(admin.ctx, term.id, termInput(form, taxonomy))
      return Astro.redirect(`${path}/${term.id}?updated=1`, 303)
    } catch (error) {
      notice = errorNotice(Astro, error)
    }
  }
  if (!notice && Astro.url.searchParams.get("updated") === "1") {
    const { t } = admin.i18n
    notice = { kind: "success", message: t("{name} updated.", { name: t(taxonomy.labelSingular) }) }
  }
  return { ...loaded, notice, term }
}
