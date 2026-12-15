import type { Context } from "hono"
import { msg } from "../msg.ts"
import { fail } from "../responses.ts"
import type { AuthEnv } from "./runtime.ts"

interface Rule {
  name: string
  match: (path: string) => boolean
  limit: number
  windowMs: number
}

const MINUTE = 60_000

// docs/04 §1 limits; the first matching rule wins. `rate_limit` from the Security plugin
// is not there yet, so sign-in uses a fixed default.
// shortcut: sign-in lockout rules (docs/11 security) are not implemented; add them with the Security plugin.
const RULES: Rule[] = [
  { name: "magic-link", match: (p) => p === "/sign-in/magic-link", limit: 3, windowMs: 5 * MINUTE },
  { name: "sign-in", match: (p) => p.startsWith("/sign-in/"), limit: 10, windowMs: MINUTE },
  { name: "sign-up", match: (p) => p.startsWith("/sign-up/"), limit: 3, windowMs: 5 * MINUTE },
  // Public comment form (`POST /entries/:id/comments`), passed in as "/comments".
  { name: "comment", match: (p) => p === "/comments", limit: 10, windowMs: MINUTE },
  // Public personal data confirmation (`POST /privacy/confirm`).
  { name: "privacy-confirm", match: (p) => p === "/privacy/confirm", limit: 10, windowMs: MINUTE },
  // OAuth 2.1 public endpoints (docs/04 §1); paths include the `/wa-api` base.
  {
    name: "oauth-register",
    match: (p) => p === "/wa-api/oauth/register",
    limit: 10,
    windowMs: MINUTE,
  },
  {
    name: "oauth-device",
    match: (p) => p === "/wa-api/oauth/device/code",
    limit: 10,
    windowMs: MINUTE,
  },
  { name: "oauth-token", match: (p) => p === "/wa-api/oauth/token", limit: 30, windowMs: MINUTE },
]

/**
 * Applies the matching auth rule per client IP. A missing IP is not exempt:
 * it shares the "unknown" bucket. Returns a 429 response or null.
 */
export async function authRateLimit(
  c: Context<AuthEnv>,
  path: string,
  ip: string | null,
): Promise<Response | null> {
  if (c.req.method !== "POST") return null
  const rule = RULES.find((candidate) => candidate.match(path))
  if (!rule) return null
  const { rateLimiter } = c.get("waAuth").platform
  const result = await rateLimiter.limit(`auth:${rule.name}:${ip ?? "unknown"}`, rule)
  const resetSeconds = Math.max(0, Math.ceil((result.resetAt.getTime() - Date.now()) / 1000))
  c.header("RateLimit-Limit", String(rule.limit))
  c.header("RateLimit-Remaining", String(result.remaining))
  c.header("RateLimit-Reset", String(resetSeconds))
  if (result.success) return null
  c.header("Retry-After", String(resetSeconds))
  return fail(c, 429, { code: "RATE_LIMITED", message: msg("Too many requests, try again later") })
}
