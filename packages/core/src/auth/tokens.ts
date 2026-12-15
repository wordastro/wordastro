import { apiTokens, nowIso, ulid } from "@wa/db"
import type { Platform } from "@wa/platform"
import { and, desc, eq } from "drizzle-orm"

const PREFIX = "wa_"
const ID_LENGTH = 26

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("")
}

/** Constant-time comparison of two equal-length strings. */
export function safeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false
  let diff = 0
  for (let index = 0; index < left.length; index += 1) {
    diff |= left.charCodeAt(index) ^ right.charCodeAt(index)
  }
  return diff === 0
}

function randomSecret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "")
}

export interface IssueTokenInput {
  userId: string
  name: string
  scopes: string[]
  expiresInDays: number | null
  /** Short-lived tokens (OAuth access tokens) can set an exact lifetime instead of days. */
  ttlMs?: number
}

/** Creates a token; the plain value is returned once and only its hash is stored. */
export async function issueToken(platform: Platform, input: IssueTokenInput) {
  const id = ulid()
  const token = `${PREFIX}${id}_${randomSecret()}`
  const now = nowIso()
  const expiresAt =
    input.ttlMs !== undefined
      ? new Date(Date.now() + input.ttlMs).toISOString()
      : input.expiresInDays === null
        ? null
        : new Date(Date.now() + input.expiresInDays * 86_400_000).toISOString()
  await platform.db.client.insert(apiTokens).values({
    id,
    userId: input.userId,
    name: input.name,
    tokenHash: await sha256Hex(token),
    scopes: input.scopes,
    expiresAt,
    createdAt: now,
    updatedAt: now,
  })
  return { id, name: input.name, scopes: input.scopes, expiresAt, createdAt: now, token }
}

export interface VerifiedToken {
  id: string
  userId: string
  scopes: string[]
}

/** Looks the token up by its embedded id, then compares hashes in constant time. */
export async function verifyToken(
  platform: Platform,
  token: string,
  ipHash: string | null,
): Promise<VerifiedToken | null> {
  if (!token.startsWith(PREFIX) || token.charAt(PREFIX.length + ID_LENGTH) !== "_") return null
  const id = token.slice(PREFIX.length, PREFIX.length + ID_LENGTH)
  const [row] = await platform.db.client.select().from(apiTokens).where(eq(apiTokens.id, id))
  if (!row) return null
  if (!safeEqual(await sha256Hex(token), row.tokenHash)) return null
  const now = nowIso()
  if (row.expiresAt && row.expiresAt <= now) return null
  await platform.db.client
    .update(apiTokens)
    .set({ lastUsedAt: now, lastUsedIpHash: ipHash })
    .where(eq(apiTokens.id, id))
  return { id: row.id, userId: row.userId, scopes: row.scopes }
}

export async function listTokens(platform: Platform, userId: string) {
  return platform.db.client
    .select({
      id: apiTokens.id,
      name: apiTokens.name,
      scopes: apiTokens.scopes,
      expiresAt: apiTokens.expiresAt,
      lastUsedAt: apiTokens.lastUsedAt,
      createdAt: apiTokens.createdAt,
    })
    .from(apiTokens)
    .where(eq(apiTokens.userId, userId))
    .orderBy(desc(apiTokens.createdAt))
}

/** Deletes one of the user's tokens; false when it does not exist or belongs to someone else. */
export async function revokeToken(
  platform: Platform,
  userId: string,
  id: string,
): Promise<boolean> {
  const owned = and(eq(apiTokens.id, id), eq(apiTokens.userId, userId))
  const rows = await platform.db.client.select({ id: apiTokens.id }).from(apiTokens).where(owned)
  if (rows.length === 0) return false
  await platform.db.client.delete(apiTokens).where(owned)
  return true
}
