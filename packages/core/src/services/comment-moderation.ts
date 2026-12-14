// Comment moderation (docs/06 §5): status changes, bulk actions, edit and admin replies.
import { type Comment, comments, nowIso, ulid, user } from "@wa/db"
import { eq } from "drizzle-orm"
import { z } from "zod"
import { msg } from "../msg.ts"
import { COMMENT_MAX_LENGTH, COMMENT_STATUSES, type CommentView, getComment } from "./comments.ts"
import { notFound, parseInput, requireCan, type ServiceContext, ServiceError } from "./context.ts"

export const COMMENT_ACTIONS = [
  "approve",
  "unapprove",
  "spam",
  "trash",
  "restore",
  "delete",
] as const
export type CommentAction = (typeof COMMENT_ACTIONS)[number]

export const commentBulkSchema = z.object({
  action: z.enum(COMMENT_ACTIONS),
  ids: z.array(z.string().min(1).max(64)).min(1).max(100),
})

const content = z.string().trim().min(1, msg("Type a comment.")).max(COMMENT_MAX_LENGTH)
const optionalUrl = z.union([z.literal(""), z.url().max(200)])

export const commentUpdateSchema = z
  .object({
    authorName: z.string().trim().max(245),
    authorEmail: z.union([z.literal(""), z.email().max(100)]),
    authorUrl: optionalUrl,
    content,
    status: z.enum(COMMENT_STATUSES),
    /** Submitted on, ISO 8601. */
    date: z.iso.datetime(),
  })
  .partial()
  .strict()

export const commentReplySchema = z.object({ content })

/** Spam and trash keep the status they came from in `meta.previousStatus`, for Restore. */
const PARKED = new Set(["spam", "trash"])

async function loadComment(ctx: ServiceContext, id: string): Promise<Comment> {
  const [row] = await ctx.platform.db.client.select().from(comments).where(eq(comments.id, id))
  if (!row) throw notFound("Comment")
  return row
}

/** The row's next status and meta for `status`; parking remembers where it came from. */
function moved(row: Comment, status: string): Pick<Comment, "status" | "meta"> {
  const { previousStatus, ...rest } = row.meta ?? {}
  if (!PARKED.has(status)) return { status, meta: rest }
  const from = PARKED.has(row.status) ? previousStatus : row.status
  return { status, meta: { ...rest, previousStatus: from ?? "pending" } }
}

async function applyAction(ctx: ServiceContext, row: Comment, action: CommentAction) {
  const db = ctx.platform.db.client
  if (action === "delete") {
    await db.delete(comments).where(eq(comments.id, row.id))
    return
  }
  let status: string = row.status
  if (action === "approve") status = "approved"
  else if (action === "unapprove") status = "pending"
  else if (action === "spam" || action === "trash") status = action
  else if (PARKED.has(row.status)) {
    const previous = row.meta?.previousStatus
    status = typeof previous === "string" && !PARKED.has(previous) ? previous : "pending"
  }
  await db
    .update(comments)
    .set({ ...moved(row, status), updatedAt: nowIso() })
    .where(eq(comments.id, row.id))
}

/** Applies one action to every id; returns how many comments changed. */
export async function moderateComments(
  ctx: ServiceContext,
  input: z.input<typeof commentBulkSchema>,
): Promise<{ action: CommentAction; count: number }> {
  requireCan(ctx, "comments:moderate")
  const { action, ids } = parseInput(commentBulkSchema, input)
  const rows = await Promise.all(ids.map((id) => loadComment(ctx, id)))
  // All or nothing: a mixed selection deletes none.
  if (action === "delete" && rows.some((row) => !PARKED.has(row.status))) {
    throw new ServiceError(
      409,
      "CONFLICT",
      msg("Only spam or trashed comments can be deleted permanently."),
    )
  }
  for (const row of rows) await applyAction(ctx, row, action)
  return { action, count: rows.length }
}

export async function updateComment(
  ctx: ServiceContext,
  id: string,
  input: z.input<typeof commentUpdateSchema>,
): Promise<CommentView> {
  requireCan(ctx, "comments:moderate")
  const { date, status, ...data } = parseInput(commentUpdateSchema, input)
  const row = await loadComment(ctx, id)
  const empty = (value: string | undefined) => (value === "" ? null : value)
  await ctx.platform.db.client
    .update(comments)
    .set({
      ...data,
      authorName: empty(data.authorName),
      authorEmail: empty(data.authorEmail),
      authorUrl: empty(data.authorUrl),
      ...(status && status !== row.status ? moved(row, status) : {}),
      ...(date ? { createdAt: new Date(date).toISOString() } : {}),
      updatedAt: nowIso(),
    })
    .where(eq(comments.id, id))
  return getComment(ctx, id)
}

/** An approved reply by the signed-in moderator, threaded under `id` on the same entry. */
export async function replyToComment(
  ctx: ServiceContext,
  id: string,
  input: z.input<typeof commentReplySchema>,
): Promise<CommentView> {
  const actor = requireCan(ctx, "comments:moderate")
  const data = parseInput(commentReplySchema, input)
  const parent = await loadComment(ctx, id)
  const db = ctx.platform.db.client
  const [author] = await db
    .select({ name: user.name, email: user.email })
    .from(user)
    .where(eq(user.id, actor.id))
  const now = nowIso()
  const replyId = ulid()
  await db.insert(comments).values({
    id: replyId,
    entryId: parent.entryId,
    parentId: parent.id,
    userId: actor.id,
    authorName: author?.name ?? null,
    authorEmail: author?.email ?? null,
    content: data.content,
    status: "approved",
    type: "comment",
    createdAt: now,
    updatedAt: now,
  })
  return getComment(ctx, replyId)
}
