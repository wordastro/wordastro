// Redirect rules (docs/11 seo §9): validation, CRUD, hit counters and the 404 log.
import { type NotFoundLog, notFoundLog, nowIso, type Redirect, redirects, ulid } from "@wa/db"
import type { Platform } from "@wa/platform"
import { eq, sql } from "drizzle-orm"
import { z } from "zod"
import { msg } from "../msg.ts"
import {
  isUniqueViolation,
  notFound,
  parseInput,
  requireCan,
  type ServiceContext,
  ServiceError,
} from "./context.ts"
import { parseRedirectImport } from "./redirect-import.ts"
import { REDIRECT_MATCHES, safeRedirectRegex } from "./redirect-match.ts"

export type { NotFoundLog, Redirect } from "@wa/db"

export const REDIRECT_CAPABILITY = "settings:manage"

const targetSchema = z
  .string()
  .trim()
  .max(2048)
  .refine(
    (value) => /^\/(?!\/)/.test(value) || /^https?:\/\//i.test(value),
    msg("Enter a site path or an absolute http(s) URL."),
  )
  .refine(
    (value) => [...value].every((char) => char.charCodeAt(0) > 31 && char.charCodeAt(0) !== 127),
    msg("Target contains control characters."),
  )

const sourceSchema = z.string().trim().min(1).max(2048)

export const redirectInputSchema = z
  .object({
    source: sourceSchema,
    target: z.string().trim().max(2048).optional(),
    match: z.enum(REDIRECT_MATCHES).default("exact"),
    code: z
      .union([z.literal(301), z.literal(302), z.literal(307), z.literal(410), z.literal(451)])
      .default(301),
    category: z.string().trim().max(100).optional(),
    enabled: z.boolean().default(true),
  })
  .superRefine((value, ctx) => {
    if (value.match === "regex") {
      if (!safeRedirectRegex(value.source)) {
        ctx.addIssue({
          code: "custom",
          path: ["source"],
          message: msg("Enter a safe regular expression of at most 256 characters."),
        })
      }
    } else if (!value.source.startsWith("/")) {
      ctx.addIssue({ code: "custom", path: ["source"], message: msg("Start the source with /.") })
    }
    if (value.code !== 410 && value.code !== 451 && !value.target) {
      ctx.addIssue({ code: "custom", path: ["target"], message: msg("Enter a target URL.") })
    }
    if (value.target) {
      const parsed = targetSchema.safeParse(value.target)
      if (!parsed.success) {
        ctx.addIssue({
          code: "custom",
          path: ["target"],
          message: parsed.error.issues[0]?.message ?? msg("Invalid target."),
        })
      }
    }
  })

export const redirectUpdateSchema = z
  .object({
    source: sourceSchema,
    target: z.string().trim().max(2048),
    match: z.enum(REDIRECT_MATCHES),
    code: z.union([z.literal(301), z.literal(302), z.literal(307), z.literal(410), z.literal(451)]),
    category: z.string().trim().max(100),
    enabled: z.boolean(),
  })
  .partial()
  .strict()

export function redirectView(row: Redirect) {
  return {
    ...row,
    label: row.target ?? String(row.code),
  }
}

export async function listRedirects(
  ctx: ServiceContext,
  query: { search?: string } = {},
): Promise<Redirect[]> {
  requireCan(ctx, REDIRECT_CAPABILITY)
  const rows = await ctx.platform.db.client
    .select()
    .from(redirects)
    .orderBy(sql`${redirects.createdAt} desc`)
  const search = query.search?.trim().toLowerCase()
  if (!search) return rows
  return rows.filter(
    (row) =>
      row.source.toLowerCase().includes(search) ||
      (row.target ?? "").toLowerCase().includes(search),
  )
}

export async function createRedirect(
  ctx: ServiceContext,
  input: z.input<typeof redirectInputSchema>,
): Promise<Redirect> {
  requireCan(ctx, REDIRECT_CAPABILITY)
  const data = parseInput(redirectInputSchema, input)
  const now = nowIso()
  try {
    const [row] = await ctx.platform.db.client
      .insert(redirects)
      .values({
        id: ulid(),
        source: data.source,
        target: data.code === 410 || data.code === 451 ? null : data.target,
        match: data.match,
        code: data.code,
        category: data.category || null,
        enabled: data.enabled,
        createdAt: now,
        updatedAt: now,
      })
      .returning()
    return row as Redirect
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ServiceError(409, "SLUG_CONFLICT", msg("A rule for this source already exists."))
    }
    throw error
  }
}

export async function updateRedirect(
  ctx: ServiceContext,
  id: string,
  input: z.input<typeof redirectUpdateSchema>,
): Promise<Redirect> {
  requireCan(ctx, REDIRECT_CAPABILITY)
  const [existing] = await ctx.platform.db.client
    .select()
    .from(redirects)
    .where(eq(redirects.id, id))
  if (!existing) throw notFound("Redirect")
  const merged = parseInput(redirectInputSchema, {
    source: input.source ?? existing.source,
    target: input.target ?? existing.target ?? undefined,
    match: input.match ?? existing.match,
    code: input.code ?? existing.code,
    category: input.category ?? existing.category ?? undefined,
    enabled: input.enabled ?? existing.enabled,
  })
  try {
    const [row] = await ctx.platform.db.client
      .update(redirects)
      .set({
        source: merged.source,
        target: merged.code === 410 || merged.code === 451 ? null : merged.target,
        match: merged.match,
        code: merged.code,
        category: merged.category || null,
        enabled: merged.enabled,
        updatedAt: nowIso(),
      })
      .where(eq(redirects.id, id))
      .returning()
    if (!row) throw notFound("Redirect")
    return row
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ServiceError(409, "SLUG_CONFLICT", msg("A rule for this source already exists."))
    }
    throw error
  }
}

export interface RedirectImportResult {
  created: number
  skipped: number
  errors: string[]
}

/** Imports parsed CSV/JSON rules; duplicate sources are skipped and invalid rows reported. */
export async function importRedirects(
  ctx: ServiceContext,
  input: { format: "csv" | "json"; data: string },
): Promise<RedirectImportResult> {
  requireCan(ctx, REDIRECT_CAPABILITY)
  if (new TextEncoder().encode(input.data).byteLength > 2 * 1024 * 1024) {
    throw new ServiceError(413, "PAYLOAD_TOO_LARGE", msg("The import file is larger than 2 MB."))
  }
  let items: ReturnType<typeof parseRedirectImport>
  try {
    items = parseRedirectImport(input.data, input.format)
  } catch (error) {
    throw new ServiceError(
      422,
      "VALIDATION_ERROR",
      error instanceof Error ? error.message : msg("Invalid file"),
    )
  }
  const result: RedirectImportResult = { created: 0, skipped: 0, errors: [] }
  for (const item of items) {
    try {
      await createRedirect(ctx, item)
      result.created += 1
    } catch (error) {
      if (error instanceof ServiceError && error.status === 409) result.skipped += 1
      else {
        result.errors.push(
          `${item.source}: ${error instanceof Error ? error.message : msg("invalid rule")}`,
        )
      }
    }
  }
  return result
}

export async function deleteRedirect(ctx: ServiceContext, id: string): Promise<void> {
  requireCan(ctx, REDIRECT_CAPABILITY)
  await ctx.platform.db.client.delete(redirects).where(eq(redirects.id, id))
}

/** Counts one served redirect; called by the site runtime after a rule matches. */
export async function recordRedirectHit(db: Platform["db"]["client"], id: string): Promise<void> {
  await db
    .update(redirects)
    .set({ hits: sql`${redirects.hits} + 1`, lastHitAt: nowIso() })
    .where(eq(redirects.id, id))
}

export interface NotFoundInput {
  path: string
  referrer?: string | null
  userAgent?: string | null
  /** Maximum stored paths; new paths are skipped once the log is full. */
  limit?: number
}

const BOT_AGENT =
  /bot|crawler|spider|crawl|slurp|bingpreview|facebookexternalhit|embedly|headless|lighthouse/i

/** True when a miss is ignored by settings or comes from a bot/crawler. */
export function shouldLogNotFound(input: {
  path: string
  userAgent?: string | null
  ignore?: string | null
}): boolean {
  if (input.userAgent && BOT_AGENT.test(input.userAgent)) return false
  for (const raw of (input.ignore ?? "").split(/\r?\n/)) {
    const pattern = raw.trim()
    if (!pattern) continue
    if (pattern.startsWith("*")) {
      if (input.path.endsWith(pattern.slice(1))) return false
    } else if (pattern.endsWith("*")) {
      if (input.path.startsWith(pattern.slice(0, -1))) return false
    } else if (input.path.includes(pattern)) {
      return false
    }
  }
  return true
}

export async function listNotFound(
  ctx: ServiceContext,
  query: { search?: string } = {},
): Promise<NotFoundLog[]> {
  requireCan(ctx, REDIRECT_CAPABILITY)
  const rows = await ctx.platform.db.client
    .select()
    .from(notFoundLog)
    .orderBy(sql`${notFoundLog.lastSeen} desc`)
  const search = query.search?.trim().toLowerCase()
  if (!search) return rows
  return rows.filter((row) => row.path.toLowerCase().includes(search))
}

/** Clears one 404 row, or the whole log when no id is given. */
export async function clearNotFound(ctx: ServiceContext, id?: string): Promise<void> {
  requireCan(ctx, REDIRECT_CAPABILITY)
  const db = ctx.platform.db.client
  if (id) await db.delete(notFoundLog).where(eq(notFoundLog.id, id))
  else await db.delete(notFoundLog)
}

/** Upserts the 404 monitor row for a path (docs/11 seo §10). */
export async function recordNotFound(
  db: Platform["db"]["client"],
  input: NotFoundInput,
): Promise<void> {
  const now = nowIso()
  const limit = input.limit ?? 1000
  const existing = await db
    .select({ id: notFoundLog.id })
    .from(notFoundLog)
    .where(eq(notFoundLog.path, input.path.slice(0, 2048)))
  if (existing.length === 0) {
    const [countRow] = await db.select({ count: sql<number>`count(*)` }).from(notFoundLog)
    if (Number(countRow?.count ?? 0) >= limit) return
  }
  await db
    .insert(notFoundLog)
    .values({
      id: ulid(),
      path: input.path.slice(0, 2048),
      referrer: input.referrer?.slice(0, 2048) ?? null,
      userAgent: input.userAgent?.slice(0, 500) ?? null,
      hits: 1,
      lastSeen: now,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: notFoundLog.path,
      set: {
        hits: sql`${notFoundLog.hits} + 1`,
        lastSeen: now,
        referrer: input.referrer?.slice(0, 2048) ?? null,
        userAgent: input.userAgent?.slice(0, 500) ?? null,
        updatedAt: now,
      },
    })
}
