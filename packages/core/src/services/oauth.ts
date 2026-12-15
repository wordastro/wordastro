// OAuth 2.1 for MCP clients (docs/09 §4): dynamic client registration, authorization code +
// PKCE and the device flow. Access tokens are ordinary `api_tokens` rows, so scope ∩ role,
// expiry and the existing Bearer verification apply unchanged; refresh tokens live in
// `oauth_grants` and rotate on every use.
import {
  nowIso,
  oauthAuthorizationCodes,
  oauthClients,
  oauthDeviceCodes,
  oauthGrants,
  ulid,
} from "@wa/db"
import type { Platform } from "@wa/platform"
import { and, eq, isNull } from "drizzle-orm"
import { TOKEN_SCOPES } from "../auth/capabilities.ts"
import { issueToken, sha256Hex } from "../auth/tokens.ts"

export const OAUTH_ACCESS_TTL_MS = 60 * 60 * 1000
const REFRESH_TTL_MS = 30 * 86_400_000
const CODE_TTL_MS = 5 * 60_000
const DEVICE_TTL_MS = 10 * 60_000
const DEVICE_INTERVAL_SECONDS = 5
const USER_CODE_ALPHABET = "BCDFGHJKLMNPQRSTVWXZ"

export type OAuthErrorCode =
  | "invalid_request"
  | "invalid_client"
  | "invalid_grant"
  | "invalid_scope"
  | "invalid_redirect_uri"
  | "unauthorized_client"
  | "unsupported_grant_type"
  | "unsupported_response_type"
  | "access_denied"
  | "authorization_pending"
  | "slow_down"
  | "expired_token"

export class OAuthError extends Error {
  readonly code: OAuthErrorCode
  readonly status: number

  constructor(code: OAuthErrorCode, message: string, status = 400) {
    super(message)
    this.code = code
    this.status = status
  }
}

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "")
}

function randomToken(bytes = 32): string {
  return base64url(crypto.getRandomValues(new Uint8Array(bytes)))
}

function userCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  const chars = [...bytes].map((byte) => USER_CODE_ALPHABET[byte % USER_CODE_ALPHABET.length])
  return `${chars.slice(0, 4).join("")}-${chars.slice(4).join("")}`
}

/** Accepts token scopes plus the `mcp` alias (maps to full access). Empty means full. */
export function parseOAuthScope(raw: string | null | undefined): string[] {
  const asked = (raw ?? "")
    .split(/\s+/)
    .map((part) => part.trim())
    .filter(Boolean)
  const values = (asked.length > 0 ? asked : ["full"]).map((part) =>
    part === "mcp" ? "full" : part,
  )
  const scopes: string[] = []
  for (const value of values) {
    if (!(TOKEN_SCOPES as readonly string[]).includes(value)) {
      throw new OAuthError("invalid_scope", `Unsupported scope: ${value}`)
    }
    if (!scopes.includes(value)) scopes.push(value)
  }
  return scopes
}

export const OAUTH_SCOPES = [...TOKEN_SCOPES, "mcp"] as const

export interface RegisteredClient {
  clientId: string
  name: string
  redirectUris: string[]
  scopes: string[]
  createdAt: string
}

function validRedirectUri(value: string): boolean {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return false
  }
  if (url.hash) return false
  if (url.protocol === "https:") return true
  if (url.protocol !== "http:") return false
  return ["localhost", "127.0.0.1", "[::1]", "::1"].includes(url.hostname)
}

/** Dynamic Client Registration (RFC 7591): public clients with PKCE, no secret. */
export async function registerClient(
  platform: Platform,
  input: { name?: string; redirectUris: string[]; scope?: string },
): Promise<RegisteredClient> {
  const name = (input.name ?? "").trim().slice(0, 120) || "MCP client"
  if (!Array.isArray(input.redirectUris) || input.redirectUris.length === 0) {
    throw new OAuthError("invalid_redirect_uri", "At least one redirect URI is required")
  }
  if (input.redirectUris.length > 5) {
    throw new OAuthError("invalid_redirect_uri", "At most five redirect URIs are allowed")
  }
  const redirectUris = [...new Set(input.redirectUris)]
  if (redirectUris.some((uri) => typeof uri !== "string" || !validRedirectUri(uri))) {
    throw new OAuthError(
      "invalid_redirect_uri",
      "Redirect URIs must be https, or http on localhost/127.0.0.1",
    )
  }
  const scopes = input.scope ? parseOAuthScope(input.scope) : ["full"]
  const clientId = `wa_client_${ulid()}`
  const now = nowIso()
  await platform.db.client.insert(oauthClients).values({
    id: clientId,
    name,
    secretHash: null,
    redirectUris,
    scopes,
    createdBy: null,
    createdAt: now,
    updatedAt: now,
  })
  return { clientId, name, redirectUris, scopes, createdAt: now }
}

interface ClientRow {
  id: string
  name: string
  redirectUris: string[] | null
  scopes: string[] | null
}

async function loadClient(platform: Platform, clientId: string): Promise<ClientRow> {
  if (!clientId) throw new OAuthError("invalid_client", "Missing client_id")
  const [row] = await platform.db.client
    .select()
    .from(oauthClients)
    .where(eq(oauthClients.id, clientId))
  if (!row) throw new OAuthError("invalid_client", "Unknown client")
  return { id: row.id, name: row.name, redirectUris: row.redirectUris, scopes: row.scopes }
}

export interface AuthorizationRequest {
  clientId: string
  clientName: string
  redirectUri: string
  scope: string
  state: string | null
  codeChallenge: string
}

/** Validates an authorization request before showing consent or redirecting back. */
export async function readAuthorizationRequest(
  platform: Platform,
  params: {
    clientId?: string | null
    redirectUri?: string | null
    responseType?: string | null
    scope?: string | null
    state?: string | null
    codeChallenge?: string | null
    codeChallengeMethod?: string | null
  },
): Promise<AuthorizationRequest> {
  const client = await loadClient(platform, params.clientId ?? "")
  const redirectUri = params.redirectUri ?? ""
  if (!(client.redirectUris ?? []).includes(redirectUri)) {
    throw new OAuthError("invalid_request", "redirect_uri is not registered for this client")
  }
  if (params.responseType !== "code") {
    throw new OAuthError(
      "unsupported_response_type" as OAuthErrorCode,
      "response_type must be code",
    )
  }
  if (params.codeChallengeMethod !== "S256" || !params.codeChallenge) {
    throw new OAuthError("invalid_request", "PKCE with S256 is required")
  }
  const scopes = parseOAuthScope(params.scope)
  const allowed = client.scopes ?? ["full"]
  if (!allowed.includes("full") && scopes.some((scope) => !allowed.includes(scope))) {
    throw new OAuthError("invalid_scope", "Scope is not allowed for this client")
  }
  const state = params.state?.slice(0, 512) ?? null
  return {
    clientId: client.id,
    clientName: client.name,
    redirectUri,
    scope: scopes.join(" "),
    state,
    codeChallenge: params.codeChallenge.slice(0, 256),
  }
}

function authorizationRedirect(
  request: AuthorizationRequest,
  values: Record<string, string | null>,
): string {
  const url = new URL(request.redirectUri)
  for (const [key, value] of Object.entries(values)) {
    if (value) url.searchParams.set(key, value)
  }
  return url.toString()
}

/** Consent decision: issues a one-time code (5 min) or redirects with access_denied. */
export async function decideAuthorization(
  platform: Platform,
  userId: string,
  request: AuthorizationRequest,
  allow: boolean,
): Promise<string> {
  if (!allow) {
    return authorizationRedirect(request, { error: "access_denied", state: request.state })
  }
  const code = `wa_code_${randomToken(24)}`
  const now = nowIso()
  await platform.db.client.insert(oauthAuthorizationCodes).values({
    id: ulid(),
    codeHash: await sha256Hex(code),
    clientId: request.clientId,
    userId,
    redirectUri: request.redirectUri,
    scope: request.scope,
    codeChallenge: request.codeChallenge,
    expiresAt: new Date(Date.now() + CODE_TTL_MS).toISOString(),
    usedAt: null,
    createdAt: now,
    updatedAt: now,
  })
  return authorizationRedirect(request, { code, state: request.state })
}

export interface TokenResponse {
  access_token: string
  token_type: "Bearer"
  expires_in: number
  refresh_token: string
  scope: string
}

async function issueTokens(
  platform: Platform,
  client: { id: string; name: string },
  userId: string,
  scope: string,
): Promise<TokenResponse> {
  const scopes = parseOAuthScope(scope)
  const access = await issueToken(platform, {
    userId,
    name: `OAuth: ${client.name}`.slice(0, 100),
    scopes,
    expiresInDays: null,
    ttlMs: OAUTH_ACCESS_TTL_MS,
  })
  const refresh = `wa_rt_${randomToken(32)}`
  const now = nowIso()
  await platform.db.client.insert(oauthGrants).values({
    id: ulid(),
    clientId: client.id,
    userId,
    scope: scopes.join(" "),
    tokenHash: await sha256Hex(refresh),
    expiresAt: new Date(Date.now() + REFRESH_TTL_MS).toISOString(),
    revokedAt: null,
    createdAt: now,
    updatedAt: now,
  })
  return {
    access_token: access.token,
    token_type: "Bearer",
    expires_in: OAUTH_ACCESS_TTL_MS / 1000,
    refresh_token: refresh,
    scope: scopes.join(" "),
  }
}

async function verifyPkce(verifier: string, challenge: string): Promise<boolean> {
  if (verifier.length < 43 || verifier.length > 128) return false
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))
  return base64url(new Uint8Array(digest)) === challenge
}

/** `grant_type=authorization_code` with PKCE verifier and redirect URI match. */
export async function exchangeAuthorizationCode(
  platform: Platform,
  input: { code: string; clientId: string; redirectUri: string; codeVerifier: string },
): Promise<TokenResponse> {
  const client = await loadClient(platform, input.clientId)
  if (!input.code || !input.redirectUri || !input.codeVerifier) {
    throw new OAuthError("invalid_request", "Missing code, redirect_uri or code_verifier")
  }
  const [row] = await platform.db.client
    .select()
    .from(oauthAuthorizationCodes)
    .where(eq(oauthAuthorizationCodes.codeHash, await sha256Hex(input.code)))
  const now = nowIso()
  if (
    !row ||
    row.usedAt ||
    row.expiresAt <= now ||
    row.clientId !== client.id ||
    row.redirectUri !== input.redirectUri
  ) {
    throw new OAuthError("invalid_grant", "Authorization code is invalid or expired")
  }
  if (!(await verifyPkce(input.codeVerifier, row.codeChallenge))) {
    throw new OAuthError("invalid_grant", "PKCE verification failed")
  }
  await platform.db.client
    .update(oauthAuthorizationCodes)
    .set({ usedAt: now, updatedAt: now })
    .where(eq(oauthAuthorizationCodes.id, row.id))
  return issueTokens(platform, client, row.userId, row.scope)
}

/** `grant_type=refresh_token`; the old refresh token is revoked and a new pair issued. */
export async function refreshOAuthTokens(
  platform: Platform,
  input: { refreshToken: string; clientId: string },
): Promise<TokenResponse> {
  const client = await loadClient(platform, input.clientId)
  if (!input.refreshToken) throw new OAuthError("invalid_request", "Missing refresh_token")
  const hash = await sha256Hex(input.refreshToken)
  const [grant] = await platform.db.client
    .select()
    .from(oauthGrants)
    .where(eq(oauthGrants.tokenHash, hash))
  const now = nowIso()
  if (
    !grant ||
    grant.revokedAt ||
    grant.clientId !== client.id ||
    !grant.userId ||
    (grant.expiresAt ? grant.expiresAt <= now : false)
  ) {
    throw new OAuthError("invalid_grant", "Refresh token is invalid or expired")
  }
  await platform.db.client
    .update(oauthGrants)
    .set({ revokedAt: now, updatedAt: now })
    .where(eq(oauthGrants.id, grant.id))
  return issueTokens(platform, client, grant.userId, grant.scope ?? "full")
}

export interface DeviceAuthorization {
  deviceCode: string
  userCode: string
  verificationUri: string
  verificationUriComplete: string
  expiresIn: number
  interval: number
  scope: string
}

/** Starts the device flow (RFC 8628): a code for the admin and one for polling. */
export async function startDeviceAuthorization(
  platform: Platform,
  input: { clientId: string; scope?: string | null },
  verificationUri: string,
): Promise<DeviceAuthorization> {
  const client = await loadClient(platform, input.clientId)
  const scopes = parseOAuthScope(input.scope)
  const allowed = client.scopes ?? ["full"]
  if (!allowed.includes("full") && scopes.some((scope) => !allowed.includes(scope))) {
    throw new OAuthError("invalid_scope", "Scope is not allowed for this client")
  }
  const deviceCode = `wa_device_${randomToken(32)}`
  let code = userCode()
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const [existing] = await platform.db.client
      .select({ id: oauthDeviceCodes.id })
      .from(oauthDeviceCodes)
      .where(eq(oauthDeviceCodes.userCode, code))
    if (!existing) break
    code = userCode()
  }
  const now = nowIso()
  await platform.db.client.insert(oauthDeviceCodes).values({
    id: ulid(),
    deviceCodeHash: await sha256Hex(deviceCode),
    userCode: code,
    clientId: client.id,
    scope: scopes.join(" "),
    status: "pending",
    userId: null,
    expiresAt: new Date(Date.now() + DEVICE_TTL_MS).toISOString(),
    interval: DEVICE_INTERVAL_SECONDS,
    lastPolledAt: null,
    createdAt: now,
    updatedAt: now,
  })
  return {
    deviceCode,
    userCode: code,
    verificationUri,
    verificationUriComplete: `${verificationUri}?user_code=${encodeURIComponent(code)}`,
    expiresIn: DEVICE_TTL_MS / 1000,
    interval: DEVICE_INTERVAL_SECONDS,
    scope: scopes.join(" "),
  }
}

export function normalizeUserCode(raw: string): string {
  const compact = raw.toUpperCase().replace(/[^A-Z0-9]/g, "")
  return compact.length === 8
    ? `${compact.slice(0, 4)}-${compact.slice(4)}`
    : raw.trim().toUpperCase()
}

export interface DeviceRequestView {
  clientName: string
  scope: string
  status: string
  expired: boolean
}

/** Looks up a device request for the approval screen by its user code. */
export async function getDeviceRequest(
  platform: Platform,
  rawCode: string,
): Promise<DeviceRequestView | null> {
  const code = normalizeUserCode(rawCode)
  if (!code) return null
  const [row] = await platform.db.client
    .select()
    .from(oauthDeviceCodes)
    .where(eq(oauthDeviceCodes.userCode, code))
  if (!row) return null
  const [client] = await platform.db.client
    .select({ name: oauthClients.name })
    .from(oauthClients)
    .where(eq(oauthClients.id, row.clientId))
  return {
    clientName: client?.name ?? "MCP client",
    scope: row.scope,
    status: row.status,
    expired: row.expiresAt <= nowIso(),
  }
}

/** Approves or denies a pending device request; returns false when it is not pending. */
export async function decideDeviceAuthorization(
  platform: Platform,
  userId: string,
  rawCode: string,
  allow: boolean,
): Promise<boolean> {
  const code = normalizeUserCode(rawCode)
  const [row] = await platform.db.client
    .select()
    .from(oauthDeviceCodes)
    .where(eq(oauthDeviceCodes.userCode, code))
  if (!row || row.status !== "pending" || row.expiresAt <= nowIso()) return false
  const now = nowIso()
  await platform.db.client
    .update(oauthDeviceCodes)
    .set({ status: allow ? "approved" : "denied", userId: allow ? userId : null, updatedAt: now })
    .where(and(eq(oauthDeviceCodes.id, row.id), eq(oauthDeviceCodes.status, "pending")))
  return true
}

/** Polls a device request; pending/slow_down are OAuth errors the client retries. */
export async function pollDeviceToken(
  platform: Platform,
  input: { clientId: string; deviceCode: string },
): Promise<TokenResponse> {
  const client = await loadClient(platform, input.clientId)
  if (!input.deviceCode) throw new OAuthError("invalid_request", "Missing device_code")
  const [row] = await platform.db.client
    .select()
    .from(oauthDeviceCodes)
    .where(eq(oauthDeviceCodes.deviceCodeHash, await sha256Hex(input.deviceCode)))
  if (!row || row.clientId !== client.id)
    throw new OAuthError("invalid_grant", "Unknown device code")
  const nowMs = Date.now()
  const now = new Date(nowMs).toISOString()
  if (row.expiresAt <= now || row.status === "used") {
    throw new OAuthError("expired_token", "Device code has expired")
  }
  if (row.status === "denied") throw new OAuthError("access_denied", "The request was denied")
  if (row.status === "pending") {
    const last = row.lastPolledAt ? Date.parse(row.lastPolledAt) : 0
    await platform.db.client
      .update(oauthDeviceCodes)
      .set({ lastPolledAt: now, updatedAt: now })
      .where(eq(oauthDeviceCodes.id, row.id))
    if (last > 0 && nowMs - last < row.interval * 1000) {
      throw new OAuthError("slow_down", "Polling too quickly")
    }
    throw new OAuthError("authorization_pending", "Waiting for approval")
  }
  if (!row.userId) throw new OAuthError("access_denied", "The request was denied")
  await platform.db.client
    .update(oauthDeviceCodes)
    .set({ status: "used", updatedAt: now })
    .where(eq(oauthDeviceCodes.id, row.id))
  return issueTokens(platform, client, row.userId, row.scope)
}

export interface OAuthClientSummary {
  id: string
  name: string
  redirectUris: string[]
  scopes: string[]
  createdAt: string
  grants: number
  activeGrants: number
}

/** Registered MCP clients for the admin AI Access screen (newest first). */
export async function listOAuthClients(platform: Platform): Promise<OAuthClientSummary[]> {
  const db = platform.db.client
  const [clients, grants] = await Promise.all([
    db.select().from(oauthClients).orderBy(oauthClients.createdAt),
    db
      .select({ clientId: oauthGrants.clientId, revokedAt: oauthGrants.revokedAt })
      .from(oauthGrants),
  ])
  const now = nowIso()
  return clients.reverse().map((client) => {
    const rows = grants.filter((grant) => grant.clientId === client.id)
    return {
      id: client.id,
      name: client.name,
      redirectUris: client.redirectUris ?? [],
      scopes: client.scopes ?? [],
      createdAt: client.createdAt,
      grants: rows.length,
      activeGrants: rows.filter((grant) => !grant.revokedAt).length,
    }
  })
}

/** Revokes refresh grants, pending codes and the client itself; access tokens expire within an hour. */
export async function revokeOAuthClient(platform: Platform, clientId: string): Promise<void> {
  if (!clientId) throw new OAuthError("invalid_client", "Missing client_id")
  const db = platform.db.client
  const now = nowIso()
  await db
    .update(oauthGrants)
    .set({ revokedAt: now, updatedAt: now })
    .where(and(eq(oauthGrants.clientId, clientId), isNull(oauthGrants.revokedAt)))
  await db.delete(oauthAuthorizationCodes).where(eq(oauthAuthorizationCodes.clientId, clientId))
  await db.delete(oauthDeviceCodes).where(eq(oauthDeviceCodes.clientId, clientId))
  await db.delete(oauthClients).where(eq(oauthClients.id, clientId))
}
