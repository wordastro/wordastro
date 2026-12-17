// Publication state and trash transitions of an entry (docs/13 §3 `entries`).
import { type Entry, entries, nowIso, revisions, ulid } from "@wa/db"
import { eq } from "drizzle-orm"
import { msg } from "../msg.ts"
import { actorOf, invalidate, requireCan, type ServiceContext, ServiceError } from "./context.ts"
import {
  assertCanTrash,
  type EntryView,
  entryTags,
  invalidateIfLive,
  loadEntry,
  toItem,
  toView,
  writeEntry,
  writeEntryWithRevision,
} from "./entry-access.ts"
import { after, beforeDelete, policy } from "./entry-hooks.ts"
import { autoAddPage } from "./menu-locations.ts"
import { syncStyleRegistry } from "./style-registry.ts"

function policyEvent(ctx: ServiceContext, row: Entry) {
  return {
    content: toItem(row),
    collection: row.collection,
    origin: ctx.origin ?? { source: "api" as const },
    actor: actorOf(ctx),
  }
}

/** Draft to live: policy hooks may reject; one invalidation for the entry and its collection. */
export async function publishEntry(ctx: ServiceContext, id: string): Promise<EntryView> {
  const row = await loadEntry(ctx, id)
  requireCan(ctx, "content:publish_others", row)
  if (row.status === "published") return toView(row)
  await policy(ctx, "content:beforePublish", policyEvent(ctx, row), "PUBLISH_REJECTED")
  const revisionId = ulid()
  const changes = {
    status: "published",
    publishedAt: row.publishedAt ?? nowIso(),
    scheduledAt: null,
    liveRevisionId: revisionId,
  }
  const saved = await writeEntryWithRevision(ctx, row, changes, "publish", revisionId)
  await after(ctx, "content:afterPublish", { content: toItem(saved), collection: saved.collection })
  if (row.publishedAt === null) await autoAddPage(ctx, saved)
  await invalidate(ctx, entryTags(saved))
  return toView(saved)
}

/** Live to draft. */
export async function unpublishEntry(ctx: ServiceContext, id: string): Promise<EntryView> {
  const row = await loadEntry(ctx, id)
  requireCan(ctx, "content:publish_others", row)
  if (row.status !== "published") return toView(row)
  await policy(ctx, "content:beforeUnpublish", policyEvent(ctx, row), "UNPUBLISH_REJECTED")
  const saved = await writeEntry(ctx, row, { status: "draft" })
  await after(ctx, "content:afterUnpublish", {
    content: toItem(saved),
    collection: saved.collection,
  })
  await invalidate(ctx, entryTags(saved))
  return toView(saved)
}

/** Moves an entry to the trash; a `content:beforeDelete` handler returning `false` cancels. */
export async function trashEntry(ctx: ServiceContext, id: string): Promise<EntryView> {
  const row = await loadEntry(ctx, id)
  assertCanTrash(ctx, row)
  const allowed = await beforeDelete(ctx, { id, collection: row.collection, permanent: false })
  if (!allowed) throw new ServiceError(409, "DELETE_REJECTED", msg("A plugin kept this entry"))
  const saved = await writeEntry(ctx, row, { deletedAt: nowIso() })
  await after(ctx, "content:afterDelete", { id, collection: row.collection, permanent: false })
  await invalidateIfLive(ctx, row)
  return toView(saved)
}

export async function restoreEntry(ctx: ServiceContext, id: string): Promise<EntryView> {
  const row = await loadEntry(ctx, id, true)
  assertCanTrash(ctx, row)
  const saved = await writeEntry(ctx, row, { deletedAt: null })
  await after(ctx, "content:afterRestore", { content: toItem(saved), collection: saved.collection })
  await invalidateIfLive(ctx, saved)
  return toView(saved)
}

/** Permanent delete of a trashed entry; `content:beforeDelete` does not run again (§5.5). */
export async function deleteEntryPermanently(ctx: ServiceContext, id: string): Promise<void> {
  const row = await loadEntry(ctx, id, true)
  requireCan(ctx, "content:delete_permanent")
  const db = ctx.platform.db.client
  // Explicit, because foreign keys may be off on some connections; registry decrements commit
  // with the delete in the same batch.
  await (db as unknown as { batch(items: readonly unknown[]): Promise<unknown[]> }).batch([
    db
      .update(entries)
      .set({ liveRevisionId: null, draftRevisionId: null })
      .where(eq(entries.id, id)),
    db.delete(revisions).where(eq(revisions.entryId, id)),
    db.delete(entries).where(eq(entries.id, id)),
    ...syncStyleRegistry(db, row.styleCandidates ?? [], []),
  ])
  await after(ctx, "content:afterDelete", { id, collection: row.collection, permanent: true })
  await invalidateIfLive(ctx, row)
}
