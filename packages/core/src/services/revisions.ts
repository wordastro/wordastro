// Entry history (docs/07 §4.8): list, read and restore revisions; autosave keeps a separate
// `autosave` revision without changing the entry row or its optimistic-lock version.
import { nowIso, revisions, ulid, user } from "@wa/db"
import { and, desc, eq } from "drizzle-orm"
import { z } from "zod"
import { loadCollection } from "./collections.ts"
import { notFound, parseInput, requireCan, type ServiceContext } from "./context.ts"
import { updateEntry } from "./entries.ts"
import { assertCanEdit, canRead, loadEntry } from "./entry-access.ts"
import { checkContent, type EntryUpdateInput } from "./entry-input.ts"
import { assertNotLocked } from "./locks.ts"
import { contentAsText } from "./revision-text.ts"
import { type DiffLine, diffCounts, diffLines } from "./text-diff.ts"
import { validateData } from "./validate-data.ts"

export const revisionRestoreSchema = z.object({ version: z.number().int().optional() })

export const autosaveSchema = z.object({
  title: z.string().max(500).nullable().optional(),
  excerpt: z.string().max(5000).nullable().optional(),
  content: z.unknown().optional(),
  contentFormat: z.enum(["blocks", "markdown", "mdx", "html"]).optional(),
  data: z.record(z.string(), z.unknown()).optional(),
})

export type AutoSaveInput = z.input<typeof autosaveSchema>

export interface RevisionSummary {
  id: string
  entryId: string
  kind: string
  title: string | null
  excerpt: string | null
  authorId: string | null
  authorName: string | null
  note: string | null
  createdAt: string
  contentFormat: string
}

export interface RevisionDetail extends RevisionSummary {
  content: unknown
  data: Record<string, unknown> | null
  meta: Record<string, unknown> | null
}

function formatOf(
  row: { content: unknown; meta: Record<string, unknown> | null },
  fallback: string,
) {
  const fromMeta = row.meta?.contentFormat
  if (typeof fromMeta === "string") return fromMeta
  if (typeof row.content === "string") return "markdown"
  if (Array.isArray(row.content)) return "blocks"
  return fallback
}

async function loadRevision(ctx: ServiceContext, entryId: string, revisionId: string) {
  const entry = await loadEntry(ctx, entryId)
  if (!canRead(ctx, entry)) throw notFound("Entry")
  const [match] = await ctx.platform.db.client
    .select({ revision: revisions, authorName: user.name })
    .from(revisions)
    .leftJoin(user, eq(revisions.authorId, user.id))
    .where(and(eq(revisions.id, revisionId), eq(revisions.entryId, entryId)))
  if (!match) throw notFound("Revision")
  return { entry, row: match.revision, authorName: match.authorName }
}

export async function listRevisions(
  ctx: ServiceContext,
  entryId: string,
): Promise<RevisionSummary[]> {
  requireCan(ctx, "content:read")
  const entry = await loadEntry(ctx, entryId)
  if (!canRead(ctx, entry)) throw notFound("Entry")
  const rows = await ctx.platform.db.client
    .select({ revision: revisions, authorName: user.name })
    .from(revisions)
    .leftJoin(user, eq(revisions.authorId, user.id))
    .where(eq(revisions.entryId, entryId))
    .orderBy(desc(revisions.createdAt), desc(revisions.id))
  return rows.map(({ revision, authorName }) => ({
    id: revision.id,
    entryId: revision.entryId,
    kind: revision.kind,
    title: revision.title,
    excerpt: revision.excerpt,
    authorId: revision.authorId,
    authorName,
    note: revision.note,
    createdAt: revision.createdAt,
    contentFormat: formatOf(
      { content: revision.content, meta: revision.meta },
      entry.contentFormat,
    ),
  }))
}

export async function getRevision(
  ctx: ServiceContext,
  entryId: string,
  revisionId: string,
): Promise<RevisionDetail> {
  requireCan(ctx, "content:read")
  const { entry, row, authorName } = await loadRevision(ctx, entryId, revisionId)
  return {
    id: row.id,
    entryId: row.entryId,
    kind: row.kind,
    title: row.title,
    excerpt: row.excerpt,
    authorId: row.authorId,
    authorName,
    note: row.note,
    createdAt: row.createdAt,
    contentFormat: formatOf({ content: row.content, meta: row.meta }, entry.contentFormat),
    content: row.content,
    data: row.data ?? null,
    meta: row.meta ?? null,
  }
}

export interface RevisionDiff {
  lines: DiffLine[]
  added: number
  removed: number
  beforeFormat: string
  afterFormat: string
}

/** Line diff between a revision snapshot and the current saved entry. */
export async function getRevisionDiff(
  ctx: ServiceContext,
  entryId: string,
  revisionId: string,
): Promise<RevisionDiff> {
  requireCan(ctx, "content:read")
  const { entry, row } = await loadRevision(ctx, entryId, revisionId)
  const beforeFormat = formatOf({ content: row.content, meta: row.meta }, entry.contentFormat)
  const before = contentAsText(row.content, beforeFormat)
  const after = contentAsText(entry.content, entry.contentFormat)
  const lines = diffLines(before, after)
  return {
    lines,
    ...diffCounts(lines),
    beforeFormat,
    afterFormat: entry.contentFormat,
  }
}

/** Restores a snapshot through `updateEntry`, so validation, revisions and cache all apply. */
export async function restoreRevision(
  ctx: ServiceContext,
  entryId: string,
  revisionId: string,
  input: { version?: number } = {},
) {
  const data = parseInput(revisionRestoreSchema, input)
  const row = await loadEntry(ctx, entryId)
  assertCanEdit(ctx, row)
  await assertNotLocked(ctx, entryId, row.locale)
  const { row: revision } = await loadRevision(ctx, entryId, revisionId)
  const contentFormat = formatOf(
    { content: revision.content, meta: revision.meta },
    row.contentFormat,
  ) as EntryUpdateInput["contentFormat"]
  const payload: EntryUpdateInput = {
    ...(data.version !== undefined ? { version: data.version } : {}),
    title: revision.title,
    excerpt: revision.excerpt,
    content: revision.content,
    contentFormat,
    ...(revision.data ? { data: revision.data } : {}),
  }
  return updateEntry(ctx, entryId, payload, { kind: "restore" })
}

/**
 * Saves a separate autosave snapshot (kind `autosave`) without touching the entry row/version,
 * so the form's optimistic lock stays valid.
 */
export async function autosaveEntry(
  ctx: ServiceContext,
  entryId: string,
  input: AutoSaveInput,
): Promise<{ savedAt: string; revisionId: string }> {
  const actor = requireCan(ctx, "content:edit_own")
  const data = parseInput(autosaveSchema, input)
  const row = await loadEntry(ctx, entryId)
  assertCanEdit(ctx, row)
  await assertNotLocked(ctx, entryId, row.locale)
  const collection = await loadCollection(ctx, row.collection)
  if (!collection) throw notFound("Collection")
  const contentFormat = data.contentFormat ?? row.contentFormat
  const body = await checkContent(contentFormat, data.content ?? row.content)
  const mergedData = { ...(row.data ?? {}), ...(data.data ?? {}) }
  if (data.data) validateData(collection.fields, data.data, mergedData)
  const now = nowIso()
  const revisionId = ulid()
  const db = ctx.platform.db.client
  await db
    .delete(revisions)
    .where(and(eq(revisions.entryId, entryId), eq(revisions.kind, "autosave")))
  await db.insert(revisions).values({
    id: revisionId,
    entryId,
    kind: "autosave",
    title: data.title !== undefined ? data.title : row.title,
    excerpt: data.excerpt !== undefined ? data.excerpt : row.excerpt,
    content: body ?? null,
    data: mergedData,
    meta: { contentFormat },
    authorId: actor.id,
    note: null,
    createdAt: now,
    updatedAt: now,
  })
  return { savedAt: now, revisionId }
}
