import { type Entry, entries, nowIso, revisions, ulid } from "@wa/db"
import { and, desc, eq, isNull, lt, or, type SQL, sql } from "drizzle-orm"
import { can } from "../auth/capabilities.ts"
import { msg } from "../msg.ts"
import { loadCollection } from "./collections.ts"
import {
  actorOf,
  isUniqueViolation,
  notFound,
  parseInput,
  requireCan,
  type ServiceContext,
  ServiceError,
} from "./context.ts"
import {
  assertCanEdit,
  canRead,
  type EntryView,
  invalidateIfLive,
  loadEntry,
  toItem,
  toView,
  writeEntryWithRevision,
} from "./entry-access.ts"
import { columnChanges } from "./entry-columns.ts"
import { after, beforeSave } from "./entry-hooks.ts"
import {
  assertSlugFree,
  checkContent,
  type EntryCreateInput,
  type EntryListInput,
  type EntryUpdateInput,
  entryCreateSchema,
  entryListSchema,
  entryUpdateSchema,
  slugConflict,
  slugify,
  splitContent,
  submitted,
} from "./entry-input.ts"
import { assertNotLocked } from "./locks.ts"
import { candidatesFor, syncStyleRegistry } from "./style-registry.ts"
import { validateData } from "./validate-data.ts"

type BatchClient = { batch(items: readonly unknown[]): Promise<unknown[]> }

export async function listEntries(
  ctx: ServiceContext,
  input: EntryListInput = {},
): Promise<{ items: EntryView[]; nextCursor: string | null }> {
  const user = requireCan(ctx, "content:read")
  const query = parseInput(entryListSchema, input)
  const filters: (SQL | undefined)[] = [isNull(entries.deletedAt)]
  if (query.collection) filters.push(eq(entries.collection, query.collection))
  if (query.status) filters.push(eq(entries.status, query.status))
  if (query.cursor) filters.push(lt(entries.id, query.cursor))
  if (!can(user, "content:read_drafts")) filters.push(eq(entries.status, "published"))
  else if (!can(user, "content:edit_others")) {
    filters.push(or(eq(entries.status, "published"), eq(entries.authorId, user.id)))
  }
  const rows = await ctx.platform.db.client
    .select()
    .from(entries)
    .where(and(...filters))
    .orderBy(desc(entries.id))
    .limit(query.limit + 1)
  const page = rows.slice(0, query.limit)
  const nextCursor = rows.length > query.limit ? (page.at(-1)?.id ?? null) : null
  return { items: page.map(toView), nextCursor }
}

export async function getEntry(ctx: ServiceContext, id: string): Promise<EntryView> {
  requireCan(ctx, "content:read")
  const row = await loadEntry(ctx, id)
  if (!canRead(ctx, row)) throw notFound("Entry")
  return toView(row)
}

export async function createEntry(
  ctx: ServiceContext,
  input: EntryCreateInput,
): Promise<EntryView> {
  const user = requireCan(ctx, "content:create")
  const data = parseInput(entryCreateSchema, input)
  const collection = await loadCollection(ctx, data.collection)
  if (!collection?.active) throw notFound("Collection")
  const id = ulid()
  const content = await beforeSave(ctx, {
    content: submitted(data),
    collection: collection.slug,
    isNew: true,
    id: null,
    actor: actorOf(ctx),
  })
  const fields = splitContent(content)
  validateData(collection.fields, fields.data)
  const contentFormat = data.contentFormat ?? "blocks"
  const body = await checkContent(contentFormat, data.content)
  const db = ctx.platform.db.client
  const styleCandidates = await candidatesFor(body, contentFormat, db)
  const columns = await columnChanges(ctx, data, null, collection.slug)
  const now = nowIso()
  const row = {
    ...columns,
    id,
    collection: collection.slug,
    slug: data.slug ?? (slugify(fields.title ?? "") || id.toLowerCase()),
    status: data.status ?? "draft",
    title: fields.title ?? null,
    excerpt: fields.excerpt ?? null,
    content: body ?? null,
    contentFormat,
    styleCandidates,
    data: fields.data,
    authorId: columns.authorId ?? user.id,
    locale: data.locale ?? "en",
    translationGroup: id,
    createdAt: now,
    updatedAt: now,
  }
  await assertSlugFree(ctx, row)
  let created: Entry | undefined
  try {
    const items = [
      db.insert(entries).values(row).returning(),
      ...syncStyleRegistry(db, [], styleCandidates),
    ]
    const results = await (db as unknown as BatchClient).batch(items)
    created = (results[0] as Entry[] | undefined)?.[0]
  } catch (error) {
    if (isUniqueViolation(error)) throw slugConflict()
    throw error
  }
  const saved = created as Entry
  await after(ctx, "content:afterSave", {
    content: toItem(saved),
    collection: saved.collection,
    isNew: true,
    actor: actorOf(ctx),
  })
  return toView(saved)
}

/** Saves submitted fields, keeps a revision of the result and purges a live entry's cache. */
export async function updateEntry(
  ctx: ServiceContext,
  id: string,
  input: EntryUpdateInput,
  options: { kind?: string } = {},
): Promise<EntryView> {
  const data = parseInput(entryUpdateSchema, input)
  const row = await loadEntry(ctx, id)
  assertCanEdit(ctx, row)
  await assertNotLocked(ctx, id, row.locale)
  if (data.version !== undefined && data.version !== row.version) {
    throw new ServiceError(409, "VERSION_CONFLICT", msg("The entry was changed by someone else"))
  }
  const collection = await loadCollection(ctx, row.collection)
  if (!collection) throw notFound("Collection")
  const content = await beforeSave(ctx, {
    content: submitted(data),
    collection: row.collection,
    isNew: false,
    id,
    actor: actorOf(ctx),
  })
  const fields = splitContent(content)
  const merged = { ...row.data, ...fields.data }
  validateData(collection.fields, fields.data, merged)
  const contentFormat = data.contentFormat ?? row.contentFormat
  const body = await checkContent(contentFormat, data.content)
  const styleCandidates = await candidatesFor(
    body !== undefined ? body : row.content,
    contentFormat,
    ctx.platform.db.client,
  )
  if (data.slug && data.slug !== row.slug)
    await assertSlugFree(ctx, { ...row, slug: data.slug }, id)
  const columns = await columnChanges(ctx, data, row, row.collection)
  let saved: Entry
  const revisionId = ulid()
  const written = sql`exists (select 1 from ${revisions} where ${revisions.id} = ${revisionId})`
  try {
    saved = await writeEntryWithRevision(
      ctx,
      row,
      {
        ...columns,
        ...(data.slug ? { slug: data.slug } : {}),
        ...(fields.title !== undefined ? { title: fields.title } : {}),
        ...(fields.excerpt !== undefined ? { excerpt: fields.excerpt } : {}),
        ...(body !== undefined ? { content: body } : {}),
        ...(contentFormat !== row.contentFormat ? { contentFormat } : {}),
        styleCandidates,
        ...(data.status && row.status !== "published" ? { status: data.status } : {}),
        data: merged,
      },
      options.kind ?? "manual",
      revisionId,
      syncStyleRegistry(
        ctx.platform.db.client,
        row.styleCandidates ?? [],
        styleCandidates,
        written,
      ),
    )
  } catch (error) {
    if (isUniqueViolation(error)) throw slugConflict()
    throw error
  }
  await after(ctx, "content:afterSave", {
    content: toItem(saved),
    collection: saved.collection,
    isNew: false,
    actor: actorOf(ctx),
  })
  await invalidateIfLive(ctx, row, saved)
  return toView(saved)
}
