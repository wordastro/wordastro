// Home design revision history (docs/20 §7): every save writes a `theme_document_revisions`
// snapshot; the editor can list snapshots and restore one (which is validated and saved again).
import type { BlockNode } from "@wa/blocks"
import { themeDocumentRevisions, themeTemplates, user } from "@wa/db"
import { and, desc, eq } from "drizzle-orm"
import { notFound, requireCan, type ServiceContext } from "./context.ts"
import { DESIGN_CAPABILITY, HOME_TEMPLATE_SLUG, SITE_THEME, saveSiteDesign } from "./site-design.ts"

export interface DesignRevisionSummary {
  id: string
  kind: string
  summary: string
  authorId: string | null
  authorName: string | null
  createdAt: string
}

function textNode(node: Partial<BlockNode>): string {
  const rich = node.attrs?.text as { spans?: { text?: string }[] } | undefined
  return (
    rich?.spans
      ?.map((span) => span.text ?? "")
      .join(" ")
      .replace(/\s+/g, " ")
      .trim() ?? ""
  )
}

function findText(blocks: unknown, headingOnly: boolean): string {
  if (!Array.isArray(blocks)) return ""
  for (const raw of blocks) {
    const node = raw as Partial<BlockNode>
    if (!headingOnly || node._type === "core/heading") {
      const own = textNode(node)
      if (own) return own
    }
    const nested = findText(node.children, headingOnly)
    if (nested) return nested
  }
  return ""
}

function firstText(blocks: unknown): string {
  return findText(blocks, true) || findText(blocks, false)
}

const home = and(eq(themeTemplates.theme, SITE_THEME), eq(themeTemplates.slug, HOME_TEMPLATE_SLUG))

export async function listDesignRevisions(ctx: ServiceContext): Promise<DesignRevisionSummary[]> {
  requireCan(ctx, DESIGN_CAPABILITY)
  const db = ctx.platform.db.client
  const [row] = await db.select({ id: themeTemplates.id }).from(themeTemplates).where(home)
  if (!row) return []
  const rows = await db
    .select({ revision: themeDocumentRevisions, authorName: user.name })
    .from(themeDocumentRevisions)
    .leftJoin(user, eq(themeDocumentRevisions.authorId, user.id))
    .where(
      and(
        eq(themeDocumentRevisions.documentKind, "template"),
        eq(themeDocumentRevisions.documentId, row.id),
      ),
    )
    .orderBy(desc(themeDocumentRevisions.createdAt), desc(themeDocumentRevisions.id))
  return rows.map(({ revision, authorName }) => ({
    id: revision.id,
    kind: revision.kind,
    summary: firstText(revision.content).slice(0, 100),
    authorId: revision.authorId,
    authorName,
    createdAt: revision.createdAt,
  }))
}

export async function restoreDesignRevision(ctx: ServiceContext, revisionId: string) {
  requireCan(ctx, DESIGN_CAPABILITY)
  const db = ctx.platform.db.client
  const [revision] = await db
    .select()
    .from(themeDocumentRevisions)
    .where(eq(themeDocumentRevisions.id, revisionId))
  if (!revision || revision.documentKind !== "template") throw notFound("Revision")
  const [row] = await db.select({ id: themeTemplates.id }).from(themeTemplates).where(home)
  if (row && revision.documentId !== row.id) throw notFound("Revision")
  return saveSiteDesign(ctx, { content: revision.content, kind: "restore" })
}
