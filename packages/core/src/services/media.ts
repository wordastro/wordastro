// Media library service (docs/06 §4): upload with server-side checks, list, edit, delete, serve.
import { type Media, media, mediaUsage, nowIso, options, ulid, user } from "@wa/db"
import type { Platform } from "@wa/platform"
import { and, count, desc, eq, inArray, like, notExists, or, type SQL, sql } from "drizzle-orm"
import { z } from "zod"
import { can } from "../auth/capabilities.ts"
import { msg } from "../msg.ts"
import { notFound, parseInput, requireCan, type ServiceContext, ServiceError } from "./context.ts"
import {
  extensionOf,
  imageSize,
  MEDIA_TYPES,
  type MediaGroup,
  mimesOf,
  sanitizeFilename,
  sniffImage,
} from "./media-files.ts"

export const DEFAULT_MAX_UPLOAD_SIZE = 25 * 1024 * 1024
/** Public path that streams stored files (`apps/web/src/pages/wa-media`). */
export const MEDIA_URL_BASE = "/wa-media"

export interface MediaView extends Media {
  url: string
}

export interface MediaDetail extends MediaView {
  authorName: string | null
}

const GROUPS = ["images", "audio", "video", "documents", "spreadsheets", "archives"] as const

export const mediaListSchema = z.object({
  type: z.enum([...GROUPS, "unattached", "mine"]).optional(),
  /** Upload month as `YYYYMM`. */
  m: z
    .string()
    .regex(/^\d{6}$/)
    .optional(),
  s: z.string().max(200).optional(),
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(100).default(40),
})

export const mediaUpdateSchema = z
  .object({
    alt: z.string().max(1000),
    title: z.string().max(500),
    caption: z.string().max(5000),
    description: z.string().max(20000),
  })
  .partial()
  .strict()

export type MediaListInput = z.input<typeof mediaListSchema>

export interface MediaPage {
  items: MediaView[]
  total: number
  page: number
  pages: number
}

const view = (row: Media): MediaView => ({ ...row, url: `${MEDIA_URL_BASE}/${row.storageKey}` })
const invalid = (message: string) =>
  new ServiceError(422, "VALIDATION_ERROR", message, { file: message })

/** `site:max_upload_size` in bytes; the default when unset or not a positive number. */
export async function maxUploadSize(platform: Platform): Promise<number> {
  const [row] = await platform.db.client
    .select({ value: options.value })
    .from(options)
    .where(eq(options.key, "site:max_upload_size"))
  const value = Number(row?.value)
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_MAX_UPLOAD_SIZE
}

export interface UploadMediaOptions {
  title?: string
  alt?: string
  meta?: Record<string, unknown>
}

/** Stores one upload; the type comes from the extension allow-list and, for images, magic bytes. */
export async function uploadMedia(
  ctx: ServiceContext,
  file: File,
  options: UploadMediaOptions = {},
): Promise<MediaView> {
  const actor = requireCan(ctx, "media:upload")
  const filename = sanitizeFilename(file.name)
  const type = MEDIA_TYPES[extensionOf(filename)]
  if (!type) throw invalid(msg("This file type is not allowed."))
  if (file.size === 0) throw invalid(msg("The file is empty."))
  const limit = await maxUploadSize(ctx.platform)
  if (file.size > limit) {
    throw new ServiceError(
      413,
      "PAYLOAD_TOO_LARGE",
      msg("The file exceeds the maximum upload size."),
    )
  }
  const data = new Uint8Array(await file.arrayBuffer())
  let size: { width: number; height: number } | null = null
  if (type.group === "images") {
    if (sniffImage(data) !== type.mime)
      throw invalid(msg("The file content does not match its type."))
    size = imageSize(data, type.mime)
  }
  const id = ulid()
  const now = nowIso()
  const storageKey = `${now.slice(0, 4)}/${now.slice(5, 7)}/${id.toLowerCase()}-${filename}`
  const hash = await crypto.subtle.digest("SHA-256", data)
  await ctx.platform.storage.put(storageKey, data, { contentType: type.mime })
  const row = {
    id,
    storageKey,
    filename,
    mime: type.mime,
    size: data.byteLength,
    width: size?.width ?? null,
    height: size?.height ?? null,
    title: options.title ?? filename.replace(/\.[^.]+$/, ""),
    alt: options.alt ?? null,
    meta: options.meta ?? null,
    contentHash: [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join(""),
    status: "ready",
    authorId: actor.id,
    createdAt: now,
    updatedAt: now,
  }
  try {
    await ctx.platform.db.client.insert(media).values(row)
  } catch (error) {
    await ctx.platform.storage.delete(storageKey)
    throw error
  }
  return getMedia(ctx, id)
}

export function escapeLike(value: string): string {
  return `%${value.replace(/[\\%_]/g, (char) => `\\${char}`)}%`
}

/**
 * One page of the library, newest first.
 * shortcut: page/offset pagination; switch to cursor pagination for very large libraries.
 */
export async function listMedia(ctx: ServiceContext, input: MediaListInput): Promise<MediaPage> {
  const actor = requireCan(ctx, "media:upload")
  const query = parseInput(mediaListSchema, input)
  const filters: (SQL | undefined)[] = []
  const db = ctx.platform.db.client
  if (query.type === "mine") filters.push(eq(media.authorId, actor.id))
  else if (query.type === "unattached") {
    filters.push(notExists(db.select().from(mediaUsage).where(eq(mediaUsage.mediaId, media.id))))
  } else if (query.type) filters.push(inArray(media.mime, mimesOf(query.type as MediaGroup)))
  if (query.m) filters.push(like(media.createdAt, `${query.m.slice(0, 4)}-${query.m.slice(4)}-%`))
  if (query.s) {
    const pattern = escapeLike(query.s)
    filters.push(
      or(
        ...[media.filename, media.title, media.alt, media.caption].map(
          (column) => sql`${column} like ${pattern} escape '\\'`,
        ),
      ),
    )
  }
  const where = and(...filters)
  const [totalRow] = await db.select({ total: count() }).from(media).where(where)
  const total = totalRow?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / query.perPage))
  const page = Math.min(query.page, pages)
  const rows = await db
    .select()
    .from(media)
    .where(where)
    .orderBy(desc(media.createdAt), desc(media.id))
    .limit(query.perPage)
    .offset((page - 1) * query.perPage)
  return { items: rows.map(view), total, page, pages }
}

/** Upload months (`YYYY-MM`), newest first, for the date filter. */
export async function mediaMonths(ctx: ServiceContext): Promise<string[]> {
  requireCan(ctx, "media:upload")
  const month = sql<string>`substr(${media.createdAt}, 1, 7)`
  const rows = await ctx.platform.db.client
    .selectDistinct({ month })
    .from(media)
    .orderBy(desc(month))
  return rows.map((row) => row.month)
}

export async function getMedia(ctx: ServiceContext, id: string): Promise<MediaDetail> {
  requireCan(ctx, "media:upload")
  const [row] = await ctx.platform.db.client
    .select({ item: media, authorName: user.name })
    .from(media)
    .leftJoin(user, eq(user.id, media.authorId))
    .where(eq(media.id, id))
  if (!row) throw notFound("Media")
  return { ...view(row.item), authorName: row.authorName ?? null }
}

/** Own files need `media:upload`; other users' files need `media:edit_others`. */
async function editable(ctx: ServiceContext, id: string): Promise<MediaDetail> {
  const item = await getMedia(ctx, id)
  if (item.authorId !== ctx.user?.id && !can(ctx.user, "media:edit_others")) {
    throw new ServiceError(403, "FORBIDDEN", msg("Missing capability: media:edit_others"))
  }
  return item
}

export async function updateMedia(
  ctx: ServiceContext,
  id: string,
  input: z.input<typeof mediaUpdateSchema>,
): Promise<MediaDetail> {
  const data = parseInput(mediaUpdateSchema, input)
  await editable(ctx, id)
  await ctx.platform.db.client
    .update(media)
    .set({ ...data, updatedAt: nowIso() })
    .where(eq(media.id, id))
  return getMedia(ctx, id)
}

/** Permanent: the row goes first, so a failed object delete leaves an orphan file, not a broken row. */
export async function deleteMedia(ctx: ServiceContext, id: string): Promise<void> {
  const item = await editable(ctx, id)
  await ctx.platform.db.client.delete(media).where(eq(media.id, id))
  await ctx.platform.storage.delete(item.storageKey)
}
