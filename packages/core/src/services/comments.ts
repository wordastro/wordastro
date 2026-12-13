// Comments screen (docs/06 §5): list with tabs, type/entry filters and search; one comment.
import { type Comment, comments, entries } from "@wa/db"
import { and, count, desc, eq, inArray, or, type SQL, sql } from "drizzle-orm"
import { z } from "zod"
import { notFound, parseInput, requireCan, type ServiceContext } from "./context.ts"
import { escapeLike } from "./media.ts"

export const COMMENT_STATUSES = ["pending", "approved", "spam", "trash"] as const
/** Longest comment body accepted from visitors and moderators. */
export const COMMENT_MAX_LENGTH = 10_000
const PING_TYPES = ["pingback", "trackback"]
/** The "All" and "Mine" tabs show comments that are neither spam nor trashed. */
const LIVE = ["pending", "approved"]

export const commentListSchema = z.object({
  status: z.enum(["all", "mine", ...COMMENT_STATUSES]).default("all"),
  comment_type: z.enum(["all", "comment", "pings"]).default("all"),
  s: z.string().max(200).optional(),
  entry: z.string().min(1).max(64).optional(),
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(100).default(20),
})

export type CommentListInput = z.input<typeof commentListSchema>

export interface CommentView extends Comment {
  entryTitle: string | null
  entryCollection: string
  /** Approved comments on the same entry. */
  entryApproved: number
  /** Author name of the comment this one replies to. */
  parentAuthor: string | null
}

export interface CommentCounts {
  all: number
  mine: number
  pending: number
  approved: number
  spam: number
  trash: number
}

export interface CommentPage {
  items: CommentView[]
  total: number
  page: number
  pages: number
  counts: CommentCounts
}

const joined = {
  comment: comments,
  entryTitle: entries.title,
  entryCollection: entries.collection,
}

/** Adds the entry's approved count and the parent's author name to each row. */
async function decorate(
  ctx: ServiceContext,
  rows: { comment: Comment; entryTitle: string | null; entryCollection: string }[],
): Promise<CommentView[]> {
  const db = ctx.platform.db.client
  const entryIds = [...new Set(rows.map((row) => row.comment.entryId))]
  const parentIds = [...new Set(rows.flatMap((row) => row.comment.parentId ?? []))]
  const approved = entryIds.length
    ? await db
        .select({ entryId: comments.entryId, total: count() })
        .from(comments)
        .where(and(inArray(comments.entryId, entryIds), eq(comments.status, "approved")))
        .groupBy(comments.entryId)
    : []
  const parents = parentIds.length
    ? await db
        .select({ id: comments.id, authorName: comments.authorName })
        .from(comments)
        .where(inArray(comments.id, parentIds))
    : []
  return rows.map(({ comment, entryTitle, entryCollection }) => ({
    ...comment,
    entryTitle,
    entryCollection,
    entryApproved: approved.find((row) => row.entryId === comment.entryId)?.total ?? 0,
    parentAuthor: comment.parentId
      ? (parents.find((row) => row.id === comment.parentId)?.authorName ?? "Anonymous")
      : null,
  }))
}

/** Tab counts; `all` and `mine` leave spam and trash out. */
export async function commentCounts(ctx: ServiceContext): Promise<CommentCounts> {
  const actor = requireCan(ctx, "comments:moderate")
  const db = ctx.platform.db.client
  const rows = await db
    .select({ status: comments.status, total: count() })
    .from(comments)
    .groupBy(comments.status)
  const [mine] = await db
    .select({ total: count() })
    .from(comments)
    .where(and(eq(comments.userId, actor.id), inArray(comments.status, LIVE)))
  const of = (status: string) => rows.find((row) => row.status === status)?.total ?? 0
  return {
    all: of("pending") + of("approved"),
    mine: mine?.total ?? 0,
    pending: of("pending"),
    approved: of("approved"),
    spam: of("spam"),
    trash: of("trash"),
  }
}

/**
 * One page of comments, newest first.
 * shortcut: page/offset pagination; switch to cursor pagination for very large sites.
 */
export async function listComments(
  ctx: ServiceContext,
  input: CommentListInput,
): Promise<CommentPage> {
  const actor = requireCan(ctx, "comments:moderate")
  const query = parseInput(commentListSchema, input)
  const filters: (SQL | undefined)[] = []
  if (query.status === "all") filters.push(inArray(comments.status, LIVE))
  else if (query.status === "mine") {
    filters.push(eq(comments.userId, actor.id), inArray(comments.status, LIVE))
  } else filters.push(eq(comments.status, query.status))
  if (query.comment_type === "comment") filters.push(eq(comments.type, "comment"))
  if (query.comment_type === "pings") filters.push(inArray(comments.type, PING_TYPES))
  if (query.entry) filters.push(eq(comments.entryId, query.entry))
  if (query.s) {
    const pattern = escapeLike(query.s)
    filters.push(
      or(
        ...[comments.authorName, comments.authorEmail, comments.content].map(
          (column) => sql`${column} like ${pattern} escape '\\'`,
        ),
      ),
    )
  }
  const where = and(...filters)
  const db = ctx.platform.db.client
  const [totalRow] = await db.select({ total: count() }).from(comments).where(where)
  const total = totalRow?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / query.perPage))
  const page = Math.min(query.page, pages)
  const rows = await db
    .select(joined)
    .from(comments)
    .innerJoin(entries, eq(entries.id, comments.entryId))
    .where(where)
    .orderBy(desc(comments.createdAt), desc(comments.id))
    .limit(query.perPage)
    .offset((page - 1) * query.perPage)
  const items = await decorate(ctx, rows)
  return { items, total, page, pages, counts: await commentCounts(ctx) }
}

export async function getComment(ctx: ServiceContext, id: string): Promise<CommentView> {
  requireCan(ctx, "comments:moderate")
  const rows = await ctx.platform.db.client
    .select(joined)
    .from(comments)
    .innerJoin(entries, eq(entries.id, comments.entryId))
    .where(eq(comments.id, id))
  const [item] = await decorate(ctx, rows)
  if (!item) throw notFound("Comment")
  return item
}

/** Pending comments for the admin menu badge; the caller checks `comments:moderate`. */
export async function pendingCommentCount(ctx: ServiceContext): Promise<number> {
  const [row] = await ctx.platform.db.client
    .select({ total: count() })
    .from(comments)
    .where(eq(comments.status, "pending"))
  return row?.total ?? 0
}
