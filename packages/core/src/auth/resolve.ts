import { roles, user } from "@wa/db/schema"
import { eq } from "drizzle-orm"
import type { Context } from "hono"
import { type BuiltinRole, ROLE_CAPABILITIES, scopeCapabilities } from "./capabilities.ts"
import type { AuthEnv, AuthRuntime } from "./runtime.ts"
import { sha256Hex, verifyToken } from "./tokens.ts"

export interface AuthUser {
  id: string
  name: string
  email: string
  role: string
}

export interface AuthState {
  user: AuthUser
  capabilities: Set<string>
  via: "session" | "token"
  tokenId?: string
}

/** A `roles` row (custom or overridden role) wins over the built-in map. */
export async function roleCapabilities(runtime: AuthRuntime, role: string): Promise<string[]> {
  const rows = await runtime.platform.db.client
    .select({ capabilities: roles.capabilities })
    .from(roles)
    .where(eq(roles.name, role))
  if (rows[0]) return rows[0].capabilities
  return [...(ROLE_CAPABILITIES[role as BuiltinRole] ?? [])]
}

interface Credentials {
  token: string
  /** Basic auth carries the user's email as the user name. */
  email?: string
}

/** `Authorization: Bearer wa_…` or WP-style `Basic base64(email:token)` (docs/04 §5). */
export function readCredentials(header: string | undefined): Credentials | null {
  if (!header) return null
  const [scheme, value] = header.split(" ", 2)
  if (!value) return null
  if (scheme?.toLowerCase() === "bearer") return { token: value.trim() }
  if (scheme?.toLowerCase() !== "basic") return null
  let decoded: string
  try {
    decoded = atob(value.trim())
  } catch {
    return null
  }
  const split = decoded.indexOf(":")
  if (split < 1) return null
  return { email: decoded.slice(0, split), token: decoded.slice(split + 1) }
}

async function fromToken(
  runtime: AuthRuntime,
  headers: Headers,
  credentials: Credentials,
): Promise<AuthState | null> {
  const ip = runtime.platform.clientIp.from(headers)
  const ipHash = ip ? await sha256Hex(`${await runtime.secret()}:${ip}`) : null
  const token = await verifyToken(runtime.platform, credentials.token, ipHash)
  if (!token) return null
  const [row] = await runtime.platform.db.client
    .select()
    .from(user)
    .where(eq(user.id, token.userId))
  if (!row || row.disabled) return null
  if (credentials.email && credentials.email.toLowerCase() !== row.email.toLowerCase()) return null
  const capabilities = scopeCapabilities(await roleCapabilities(runtime, row.role), token.scopes)
  return {
    user: { id: row.id, name: row.name, email: row.email, role: row.role },
    capabilities,
    via: "token",
    tokenId: token.id,
  }
}

/** Cookie session only; Astro pages use it to resolve the signed-in admin without Hono. */
export async function resolveSession(
  runtime: AuthRuntime,
  headers: Headers,
): Promise<AuthState | null> {
  const auth = await runtime.auth()
  const result = await auth.api.getSession({ headers })
  if (!result || result.user.disabled) return null
  const { id, name, email, role } = result.user
  return {
    user: { id, name, email, role },
    capabilities: new Set(await roleCapabilities(runtime, role)),
    via: "session",
  }
}

/**
 * Resolves the caller once per request. An `Authorization` header is never
 * mixed with the cookie: a bad token is unauthenticated even with a session.
 */
export async function resolveAuth(c: Context<AuthEnv>): Promise<AuthState | null> {
  const cached = c.get("waAuthState")
  if (cached !== undefined) return cached
  const runtime = c.get("waAuth")
  const headers = c.req.raw.headers
  const credentials = readCredentials(headers.get("authorization") ?? undefined)
  const state = headers.has("authorization")
    ? credentials
      ? await fromToken(runtime, headers, credentials)
      : null
    : await resolveSession(runtime, headers)
  c.set("waAuthState", state)
  return state
}
