// Public comment form (docs/06 §5): visitors and signed-in users comment on a published entry.
import { collections, comments, entries, nowIso, options, ulid, user } from "@wa/db"
import { and, eq } from "drizzle-orm"
import { z } from "zod"
import { can } from "../auth/capabilities.ts"
import { msg } from "../msg.ts"
import { COMMENT_MAX_LENGTH } from "./comments.ts"
import { notFound, parseInput, type ServiceContext, ServiceError } from "./context.ts"

export const commentSubmitSchema = z.object({
  authorName: z.string().trim().max(245).optional(),
  authorEmail: z.union([z.literal(""), z.email().max(100)]).optional(),
  authorUrl: z.union([z.literal(""), z.url().max(200)]).optional(),
  content: z.string().trim().min(1, msg("Type a comment.")).max(COMMENT_MAX_LENGTH),
  parentId: z.string().min(1).max(64).optional(),
  /** Honeypot: hidden from people, so only bots fill it in. */
  phone: z.string().max(200).optional(),
})

export type CommentSubmitInput = z.input<typeof commentSubmitSchema>

/** Request facts the route supplies; the raw IP never reaches the service. */
export interface CommentOrigin {
  ipHash: string | null
  userAgent: string | null
}

export interface CommentReceipt {
  id: string
  status: string
}

const closed = (message: string) => new ServiceError(403, "COMMENTS_CLOSED", message)
const invalid = (field: string, message: string) =>
  new ServiceError(422, "VALIDATION_ERROR", message, { [field]: message })

/** `site:require_name_email`, on unless explicitly turned off. */
async function nameEmailRequired(ctx: ServiceContext): Promise<boolean> {
  const [row] = await ctx.platform.db.client
    .select({ value: options.value })
    .from(options)
    .where(eq(options.key, "site:require_name_email"))
  return ![false, 0, "0", "false"].includes(row?.value as never)
}

/**
 * Stores a visitor comment as `pending` (`approved` for moderators).
 * shortcut: no captcha, disallowed/moderation keys or link limits yet; add them with Discussion settings.
 */
export async function submitComment(
  ctx: ServiceContext,
  entryId: string,
  input: CommentSubmitInput,
  origin: CommentOrigin,
): Promise<CommentReceipt> {
  const data = parseInput(commentSubmitSchema, input)
  const db = ctx.platform.db.client
  const [row] = await db
    .select({
      entry: entries,
      commentsEnabled: collections.commentsEnabled,
      supports: collections.supports,
    })
    .from(entries)
    .innerJoin(collections, eq(collections.slug, entries.collection))
    .where(eq(entries.id, entryId))
  if (!row || row.entry.deletedAt !== null || row.entry.status !== "published") {
    throw notFound("Entry")
  }
  if (row.entry.password !== null) throw closed(msg("Comments are closed on protected content."))
  // Core collections declare comments in `supports`; others use the `comments_enabled` flag.
  const enabled = row.commentsEnabled || (row.supports ?? []).includes("comments")
  if (!enabled || row.entry.commentStatus !== "open") throw closed(msg("Comments are closed."))
  // Silently dropped: the bot sees the same answer as a person.
  if (data.phone) return { id: ulid(), status: "pending" }

  if (data.parentId) {
    const [parent] = await db
      .select({ id: comments.id })
      .from(comments)
      .where(
        and(
          eq(comments.id, data.parentId),
          eq(comments.entryId, entryId),
          eq(comments.status, "approved"),
        ),
      )
    if (!parent) throw invalid("parentId", msg("The comment you reply to was not found."))
  }

  let author = {
    authorName: data.authorName || null,
    authorEmail: data.authorEmail || null,
    authorUrl: data.authorUrl || null,
  }
  if (ctx.user) {
    const [account] = await db
      .select({ name: user.name, email: user.email })
      .from(user)
      .where(eq(user.id, ctx.user.id))
    author = { ...author, authorName: account?.name ?? null, authorEmail: account?.email ?? null }
  } else if (await nameEmailRequired(ctx)) {
    if (!author.authorName) throw invalid("authorName", msg("Enter your name."))
    if (!author.authorEmail) throw invalid("authorEmail", msg("Enter your email address."))
  }

  const id = ulid()
  const now = nowIso()
  const status = can(ctx.user, "comments:moderate") ? "approved" : "pending"
  await db.insert(comments).values({
    id,
    entryId,
    parentId: data.parentId ?? null,
    userId: ctx.user?.id ?? null,
    ...author,
    authorIpHash: origin.ipHash,
    userAgent: origin.userAgent,
    content: data.content,
    status,
    type: "comment",
    createdAt: now,
    updatedAt: now,
  })
  return { id, status }
}
