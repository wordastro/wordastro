// Home design of the site editor (docs/20 §1, docs/09 §2.4): a block tree in `theme_templates`
// (slug `front-page`), rendered by the Astro block components on the canvas and the site.
// Templates have no draft state (docs/20 §9): Save writes the live design; Publish also launches
// the site (search engine visibility on), the "Launch" button of the AI builder.
import {
  type BlockNode,
  type ComponentBlockInfo,
  createCoreRegistry,
  registerComponentBlocks,
  validateDocument,
} from "@wa/blocks"
import { nowIso, options, themeDocumentRevisions, themeTemplates, ulid } from "@wa/db"
import type { Database } from "@wa/platform"
import { loadClassValidator } from "@wa/style/delta"
import { and, eq } from "drizzle-orm"
import { msg } from "../msg.ts"
import { loadActiveComponents } from "./components.ts"
import { invalidate, requireCan, type ServiceContext, ServiceError } from "./context.ts"
import { setOptions } from "./options.ts"
import { HOME_DESIGN_PATTERN } from "./site-design-pattern.ts"
import { candidatesFor, syncStyleRegistry } from "./style-registry.ts"

export { HOME_DESIGN_PATTERN }

// shortcut: one bundled theme; read the active theme option once theme switching lands (docs/12).
export const SITE_THEME = "twentyfive"
export const HOME_TEMPLATE_SLUG = "front-page"
/** Cache tag of pages that show the home design. */
export const DESIGN_CACHE_TAG = "wa:design"
export const DESIGN_CAPABILITY = "theme:edit_styles"
/** Editor autosave draft lives in `options`; saving the design clears it. */
export const DESIGN_AUTOSAVE_KEY = "theme:design_autosave"

export interface SiteDesign {
  /** `null` when nothing is stored yet; the content is the sample pattern then. */
  id: string | null
  revision: number
  content: BlockNode[]
}

const home = and(eq(themeTemplates.theme, SITE_THEME), eq(themeTemplates.slug, HOME_TEMPLATE_SLUG))
let deployedComponents: (() => ComponentBlockInfo[] | Promise<ComponentBlockInfo[]>) | null = null

/** Host app hook for D (deploy-time) components discovered by Vite; D overrides T by name. */
export function configureDesignComponents(
  provider: (() => ComponentBlockInfo[] | Promise<ComponentBlockInfo[]>) | null,
): void {
  deployedComponents = provider
}

async function designRegistry(db?: Database) {
  const registry = createCoreRegistry()
  if (db) {
    const components = await loadActiveComponents(db.client)
    registerComponentBlocks(
      registry,
      components.map((component) => ({
        name: component.name,
        title: component.label,
        description: component.description ?? undefined,
        fields: component.document.props.map((prop) => ({
          name: prop.name,
          type: prop.type,
          ...(prop.options ? { options: prop.options } : {}),
        })),
      })),
    )
  }
  if (deployedComponents) registerComponentBlocks(registry, await deployedComponents())
  return registry
}

/** Validates a posted block tree; 422 with `content.<path>` fields on failure. */
export async function checkDesign(content: unknown, db?: Database): Promise<BlockNode[]> {
  const isValidClass = await loadClassValidator()
  const result = validateDocument(content, await designRegistry(db), { isValidClass })
  if (result.ok) return result.blocks
  const fields: Record<string, string> = {}
  for (const issue of result.issues) {
    fields[issue.path ? `content.${issue.path}` : "content"] = issue.message
  }
  throw new ServiceError(422, "VALIDATION_ERROR", msg("Invalid request"), fields)
}

/** The stored home design, or the sample pattern; for the editor. */
export async function getSiteDesign(ctx: ServiceContext): Promise<SiteDesign> {
  requireCan(ctx, DESIGN_CAPABILITY)
  const [row] = await ctx.platform.db.client.select().from(themeTemplates).where(home)
  if (!row || !Array.isArray(row.content) || row.content.length === 0) {
    return {
      id: null,
      revision: 0,
      content: await checkDesign(HOME_DESIGN_PATTERN, ctx.platform.db),
    }
  }
  return {
    id: row.id,
    revision: row.revision,
    content: await checkDesign(row.content, ctx.platform.db),
  }
}

/** The published home design for the site; `null` when none is stored. */
export async function publishedDesign(db: Database): Promise<BlockNode[] | null> {
  const [row] = await db.client
    .select()
    .from(themeTemplates)
    .where(and(home, eq(themeTemplates.status, "publish")))
  if (!row || !Array.isArray(row.content) || row.content.length === 0) return null
  const result = validateDocument(row.content, await designRegistry(db), {
    isValidClass: await loadClassValidator(),
  })
  return result.ok ? result.blocks : null
}

/** Writes the design (one revision row per save); `launch` also turns search visibility on. */
export async function saveSiteDesign(
  ctx: ServiceContext,
  input: { content: unknown; launch?: boolean; kind?: string },
): Promise<SiteDesign> {
  const user = requireCan(ctx, DESIGN_CAPABILITY)
  const content = await checkDesign(input.content, ctx.platform.db)
  const db = ctx.platform.db.client
  const now = nowIso()
  const [row] = await db.select().from(themeTemplates).where(home)
  const id = row?.id ?? ulid()
  const revision = (row?.revision ?? 0) + 1
  const values = { content, status: "publish", revision, modified: now, modifiedBy: user.id }
  const before = row ? await candidatesFor(row.content, "blocks", db) : []
  const after = await candidatesFor(content, "blocks", db)
  const writes: unknown[] = [
    row
      ? db
          .update(themeTemplates)
          .set({ ...values, updatedAt: now })
          .where(eq(themeTemplates.id, id))
      : db.insert(themeTemplates).values({
          id,
          theme: SITE_THEME,
          slug: HOME_TEMPLATE_SLUG,
          title: "Homepage",
          source: "user",
          ...values,
          createdAt: now,
          updatedAt: now,
        }),
    db.insert(themeDocumentRevisions).values({
      id: ulid(),
      documentKind: "template",
      documentId: id,
      kind: input.launch ? "publish" : (input.kind ?? "manual"),
      content,
      authorId: user.id,
      createdAt: now,
      updatedAt: now,
    }),
    ...syncStyleRegistry(db, before, after),
  ]
  await (db as unknown as { batch(items: readonly unknown[]): Promise<unknown[]> }).batch(writes)
  if (input.launch) await setOptions(ctx, { "site:blog_public": true })
  await db.delete(options).where(eq(options.key, DESIGN_AUTOSAVE_KEY))
  await invalidate(ctx, [DESIGN_CACHE_TAG])
  return { id, revision, content }
}

/** Dev/e2e seed: stores the sample pattern when no home design exists. */
export async function seedSiteDesign(db: Database): Promise<void> {
  const now = nowIso()
  await db.client
    .insert(themeTemplates)
    .values({
      id: ulid(),
      theme: SITE_THEME,
      slug: HOME_TEMPLATE_SLUG,
      title: "Homepage",
      content: HOME_DESIGN_PATTERN,
      status: "publish",
      source: "theme",
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()
}
