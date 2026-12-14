import { zValidator } from "@hono/zod-validator"
import { type Context, Hono, type MiddlewareHandler } from "hono"
import { z } from "zod"
import { TOKEN_SCOPES } from "../auth/capabilities.ts"
import { requireUser } from "../auth/guard.ts"
import { resolveAuth } from "../auth/resolve.ts"
import type { AuthEnv } from "../auth/runtime.ts"
import { issueToken, listTokens, revokeToken } from "../auth/tokens.ts"
import { msg } from "../msg.ts"
import { fail, ok } from "../responses.ts"

const createSchema = z.object({
  name: z.string().trim().min(1).max(100),
  scopes: z.array(z.enum(TOKEN_SCOPES)).min(1),
  expiresInDays: z.union([z.literal(30), z.literal(90), z.literal(365), z.null()]).default(null),
})

const idSchema = z.object({ id: z.string().min(1).max(64) })

function invalid(result: { success: boolean }, c: Context): Response | undefined {
  if (result.success) return undefined
  return fail(c, 422, { code: "VALIDATION_ERROR", message: msg("Invalid request") })
}

/** Tokens are managed from a browser session only, so a token cannot mint or revoke tokens. */
const sessionOnly: MiddlewareHandler<AuthEnv> = async function authSessionOnly(c, next) {
  const state = await resolveAuth(c)
  if (state?.via !== "session") {
    return fail(c, 403, {
      code: "FORBIDDEN",
      message: msg("API tokens are managed from a session"),
    })
  }
  await next()
}

async function currentUserId(c: Context<AuthEnv>): Promise<string> {
  const state = await resolveAuth(c)
  if (!state) throw new Error("authGuard let an anonymous request through")
  return state.user.id
}

/** Application passwords (docs/04 §5, docs/13 `api-tokens`). */
export function apiTokenRoutes() {
  return new Hono<AuthEnv>()
    .get("/api-tokens", requireUser(), sessionOnly, async (c) =>
      ok(c, await listTokens(c.get("waAuth").platform, await currentUserId(c))),
    )
    .post(
      "/api-tokens",
      requireUser(),
      sessionOnly,
      zValidator("json", createSchema, invalid),
      async (c) => {
        const input = c.req.valid("json")
        const created = await issueToken(c.get("waAuth").platform, {
          userId: await currentUserId(c),
          name: input.name,
          scopes: input.scopes,
          expiresInDays: input.expiresInDays,
        })
        return ok(c, created, 201)
      },
    )
    .delete(
      "/api-tokens/:id",
      requireUser(),
      sessionOnly,
      zValidator("param", idSchema, invalid),
      async (c) => {
        const { id } = c.req.valid("param")
        const removed = await revokeToken(c.get("waAuth").platform, await currentUserId(c), id)
        if (!removed) return fail(c, 404, { code: "NOT_FOUND", message: msg("Token not found") })
        return ok(c, { id, revoked: true })
      },
    )
}
