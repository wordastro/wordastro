// Checks and converts the editor's side panel columns (docs/06 §3.2) before a save.
import { type Entry, entries, media, user } from "@wa/db"
import { hashPassword } from "better-auth/crypto"
import { eq } from "drizzle-orm"
import { msg } from "../msg.ts"
import { requireCan, type ServiceContext, ServiceError } from "./context.ts"
import { type EntryCreateInput, plainColumns } from "./entry-input.ts"

const invalid = (field: string, message: string) =>
  new ServiceError(422, "VALIDATION_ERROR", message, { [field]: message })

/**
 * Column changes for `input`; `current` is the stored entry (absent on create).
 * Another author needs `edit_others`, private needs publish rights, a parent must
 * be another entry of the same collection, a featured image an existing media item.
 */
export async function columnChanges(
  ctx: ServiceContext,
  input: Omit<EntryCreateInput, "collection">,
  current: Pick<Entry, "id" | "collection" | "authorId"> | null,
  collection: string,
): Promise<Partial<Entry>> {
  const changes: Partial<Entry> = plainColumns(input)
  const db = ctx.platform.db.client
  const owner = current?.authorId ?? ctx.user?.id ?? null
  if (changes.authorId && changes.authorId !== owner) {
    requireCan(ctx, "content:edit_others")
    const [found] = await db.select({ id: user.id }).from(user).where(eq(user.id, changes.authorId))
    if (!found) throw invalid("authorId", msg("Unknown author"))
  }
  if (input.status === "private") {
    requireCan(ctx, "content:publish_others", { authorId: changes.authorId ?? owner })
  }
  if (changes.parentId) {
    const [parent] = await db
      .select({ collection: entries.collection })
      .from(entries)
      .where(eq(entries.id, changes.parentId))
    if (!parent || parent.collection !== collection || changes.parentId === current?.id) {
      throw invalid("parentId", msg("Choose another entry of this collection as the parent"))
    }
  }
  if (changes.featuredMediaId) {
    const [found] = await db
      .select({ id: media.id })
      .from(media)
      .where(eq(media.id, changes.featuredMediaId))
    if (!found) throw invalid("featuredMediaId", msg("Unknown media"))
  }
  if (input.password !== undefined) {
    changes.password = input.password === null ? null : await hashPassword(input.password)
  }
  return changes
}
