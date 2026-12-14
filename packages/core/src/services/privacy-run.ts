// Runs a confirmed privacy request (docs/04 §7): the export file or the erasure, and the
// signed download link (3 days) for the export file.
import { nowIso, type PrivacyRequest, privacyRequests, user } from "@wa/db"
import type { Platform, StoredObject } from "@wa/platform"
import { eq } from "drizzle-orm"
import { msg } from "../msg.ts"
import { notFound, type ServiceContext, ServiceError } from "./context.ts"
import { signPreviewToken, verifyPreviewToken } from "./preview.ts"
import { loadPrivacyRequest, type PrivacyRequestView, privacyView } from "./privacy.ts"
import {
  collectPersonalData,
  type EraseResult,
  erasePersonalData,
  renderExport,
} from "./privacy-data.ts"

const LINK_SECONDS = 3 * 86_400
// `-` never appears in a collection slug, so these tokens cannot unlock an entry preview.
const CID_PREFIX = "wa-privacy:"

export interface PrivacyRunResult {
  request: PrivacyRequestView
  /** Export only: the signed link, valid for 3 days. */
  downloadUrl?: string
  erase?: EraseResult
}

async function subjectOf(platform: Platform, row: PrivacyRequest) {
  const [found] = await platform.db.client
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, row.email))
  return { email: row.email, userId: found?.id ?? null }
}

/** Signed link to the export file; `siteUrl` is the public origin. */
export async function privacyDownloadUrl(
  platform: Platform,
  id: string,
  siteUrl: string,
): Promise<string> {
  const token = await signPreviewToken(platform, `${CID_PREFIX}${id}`, LINK_SECONDS)
  return `${siteUrl.replace(/\/$/, "")}/wa-api/privacy/download?token=${encodeURIComponent(token)}`
}

async function finish(platform: Platform, id: string, status: string, fileKey?: string | null) {
  const now = nowIso()
  await platform.db.client
    .update(privacyRequests)
    .set({
      status,
      updatedAt: now,
      ...(status === "completed" ? { completedAt: now } : {}),
      ...(fileKey !== undefined ? { fileKey } : {}),
    })
    .where(eq(privacyRequests.id, id))
}

/** Builds the export file or erases the data; a failing hook marks the request Failed. */
export async function runPrivacyRequest(
  ctx: ServiceContext,
  id: string,
  siteUrl: string,
): Promise<PrivacyRunResult> {
  const row = await loadPrivacyRequest(ctx, id)
  if (row.status === "pending") {
    throw new ServiceError(409, "CONFLICT", msg("The requester has not confirmed the request yet."))
  }
  const { platform, hooks } = ctx
  const subject = await subjectOf(platform, row)
  try {
    if (row.kind === "erase") {
      const erase = await erasePersonalData(platform, hooks, subject)
      await finish(platform, id, "completed")
      return { request: privacyView(await loadPrivacyRequest(ctx, id)), erase }
    }
    const exportedAt = nowIso()
    const groups = await collectPersonalData(platform, hooks, subject)
    const html = renderExport(row.email, groups, exportedAt)
    // A random part keeps the key unguessable; the request id ties it to the row.
    const key = `privacy/${id}-${crypto.randomUUID()}.html`
    await platform.storage.put(key, new TextEncoder().encode(html), {
      contentType: "text/html; charset=utf-8",
    })
    if (row.fileKey) await platform.storage.delete(row.fileKey)
    await finish(platform, id, "completed", key)
  } catch (error) {
    await finish(platform, id, "failed")
    if (error instanceof ServiceError) throw error
    throw new ServiceError(
      500,
      "PRIVACY_REQUEST_FAILED",
      msg("The request could not be completed."),
    )
  }
  return {
    request: privacyView(await loadPrivacyRequest(ctx, id)),
    downloadUrl: await privacyDownloadUrl(platform, id, siteUrl),
  }
}

export interface PrivacyFile {
  object: StoredObject
  filename: string
}

async function fileOf(platform: Platform, row: PrivacyRequest | undefined) {
  const object = row?.fileKey ? await platform.storage.get(row.fileKey) : null
  if (!row || !object) throw notFound("Export file")
  return { object, filename: `personal-data-${row.id}.html` }
}

/** Admin download of the stored export file. */
export async function downloadPrivacyExport(ctx: ServiceContext, id: string): Promise<PrivacyFile> {
  return fileOf(ctx.platform, await loadPrivacyRequest(ctx, id))
}

/** Public download through the signed link; a removed request takes its file with it. */
export async function downloadPrivacyByToken(
  platform: Platform,
  token: string,
): Promise<PrivacyFile> {
  const payload = await verifyPreviewToken(platform, token)
  if (!payload?.cid.startsWith(CID_PREFIX)) throw notFound("Export file")
  const id = payload.cid.slice(CID_PREFIX.length)
  const [row] = await platform.db.client
    .select()
    .from(privacyRequests)
    .where(eq(privacyRequests.id, id))
  return fileOf(platform, row)
}

/** The file as a download response. */
export function privacyFileResponse({ object, filename }: PrivacyFile): Response {
  return new Response(object.data as unknown as BodyInit, {
    headers: {
      "content-type": object.contentType || "text/html; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  })
}
