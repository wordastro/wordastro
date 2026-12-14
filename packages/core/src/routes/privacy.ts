import { zValidator } from "@hono/zod-validator"
import { type Context, Hono } from "hono"
import { z } from "zod"
import { requireCapability } from "../auth/guard.ts"
import { authRateLimit } from "../auth/rate-limit.ts"
import type { AuthEnv } from "../auth/runtime.ts"
import type { HookEngine } from "../hooks/engine.ts"
import { ok } from "../responses.ts"
import {
  completePrivacyRequest,
  confirmPrivacyRequest,
  createPrivacyRequest,
  invalidPrivacyToken,
  PRIVACY_CAPABILITY,
  PRIVACY_TOKEN,
  privacyRequestSchema,
  removePrivacyRequest,
  resendPrivacyRequest,
} from "../services/privacy.ts"
import { listPrivacyRequests, privacyListSchema } from "../services/privacy-list.ts"
import {
  downloadPrivacyByToken,
  downloadPrivacyExport,
  privacyFileResponse,
  runPrivacyRequest,
} from "../services/privacy-run.ts"
import { invalidInput, serviceContext } from "./service-context.ts"

const idParam = z.object({ id: z.string().min(1).max(64) })
const tokenQuery = z.object({ token: z.string().min(1).max(1000) })
const guard = requireCapability(PRIVACY_CAPABILITY)

// The form has no action, so it posts back to this URL with the same token.
const CONFIRM_PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Confirm your request</title></head>
<body><h1>Confirm your request</h1>
<p>Confirm the personal data request made for your email address.</p>
<form method="post"><button type="submit">Confirm request</button></form>
</body></html>`

const siteUrl = (c: Context<AuthEnv>) => c.get("waAuth").siteUrl ?? new URL(c.req.url).origin

/** Tools > Export / Erase Personal Data (docs/06 §10.7) plus the requester's public links. */
export function privacyRoutes(hooks: HookEngine) {
  return (
    new Hono<AuthEnv>()
      // GET only shows the step: mail scanners prefetch links, so confirming needs the POST.
      .get("/privacy/confirm", zValidator("query", tokenQuery, invalidInput), (c) => {
        if (!PRIVACY_TOKEN.test(c.req.valid("query").token)) throw invalidPrivacyToken()
        return c.html(CONFIRM_PAGE)
      })
      .post("/privacy/confirm", zValidator("query", tokenQuery, invalidInput), async (c) => {
        // A malformed token is refused before the limiter; only well-formed ones reach the database.
        if (!PRIVACY_TOKEN.test(c.req.valid("query").token)) throw invalidPrivacyToken()
        const platform = c.get("waAuth").platform
        const ip = platform.clientIp.from(c.req.raw.headers)
        const limited = await authRateLimit(c, "/privacy/confirm", ip)
        if (limited) return limited
        return ok(c, await confirmPrivacyRequest(platform, c.req.valid("query").token))
      })
      .get("/privacy/download", zValidator("query", tokenQuery, invalidInput), async (c) => {
        const platform = c.get("waAuth").platform
        return privacyFileResponse(
          await downloadPrivacyByToken(platform, c.req.valid("query").token),
        )
      })
      .get(
        "/privacy-requests",
        guard,
        zValidator("query", privacyListSchema, invalidInput),
        async (c) =>
          ok(c, await listPrivacyRequests(await serviceContext(c, hooks), c.req.valid("query"))),
      )
      .post(
        "/privacy-requests",
        guard,
        zValidator("json", privacyRequestSchema, invalidInput),
        async (c) => {
          const ctx = await serviceContext(c, hooks)
          return ok(c, await createPrivacyRequest(ctx, c.req.valid("json"), siteUrl(c)), 201)
        },
      )
      .post(
        "/privacy-requests/:id/resend",
        guard,
        zValidator("param", idParam, invalidInput),
        async (c) => {
          const ctx = await serviceContext(c, hooks)
          return ok(c, await resendPrivacyRequest(ctx, c.req.valid("param").id, siteUrl(c)))
        },
      )
      .post(
        "/privacy-requests/:id/complete",
        guard,
        zValidator("param", idParam, invalidInput),
        async (c) =>
          ok(
            c,
            await completePrivacyRequest(await serviceContext(c, hooks), c.req.valid("param").id),
          ),
      )
      .post(
        "/privacy-requests/:id/run",
        guard,
        zValidator("param", idParam, invalidInput),
        async (c) => {
          const ctx = await serviceContext(c, hooks)
          return ok(c, await runPrivacyRequest(ctx, c.req.valid("param").id, siteUrl(c)))
        },
      )
      .get(
        "/privacy-requests/:id/download",
        guard,
        zValidator("param", idParam, invalidInput),
        async (c) => {
          const ctx = await serviceContext(c, hooks)
          return privacyFileResponse(await downloadPrivacyExport(ctx, c.req.valid("param").id))
        },
      )
      .delete(
        "/privacy-requests/:id",
        guard,
        zValidator("param", idParam, invalidInput),
        async (c) =>
          ok(
            c,
            await removePrivacyRequest(await serviceContext(c, hooks), c.req.valid("param").id),
          ),
      )
  )
}
