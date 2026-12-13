import { zValidator } from "@hono/zod-validator"
import { Hono } from "hono"
import { z } from "zod"
import { csrfFailure, requireCapability } from "../auth/guard.ts"
import { authRateLimit } from "../auth/rate-limit.ts"
import { resolveAuth } from "../auth/resolve.ts"
import type { AuthEnv } from "../auth/runtime.ts"
import { sha256Hex } from "../auth/tokens.ts"
import type { HookEngine } from "../hooks/engine.ts"
import { ok } from "../responses.ts"
import {
  commentBulkSchema,
  commentReplySchema,
  commentUpdateSchema,
  moderateComments,
  replyToComment,
  updateComment,
} from "../services/comment-moderation.ts"
import { commentSubmitSchema, submitComment } from "../services/comment-submit.ts"
import { commentListSchema, getComment, listComments } from "../services/comments.ts"
import { invalidInput, serviceContext } from "./service-context.ts"

const idParam = z.object({ id: z.string().min(1).max(64) })

/** Admin RPC `comments` (docs/06 §5) plus the public comment form endpoint. */
export function commentRoutes(hooks: HookEngine) {
  return new Hono<AuthEnv>()
    .get(
      "/comments",
      requireCapability("comments:moderate"),
      zValidator("query", commentListSchema, invalidInput),
      async (c) => ok(c, await listComments(await serviceContext(c, hooks), c.req.valid("query"))),
    )
    .post(
      "/comments/bulk",
      requireCapability("comments:moderate"),
      zValidator("json", commentBulkSchema, invalidInput),
      async (c) =>
        ok(c, await moderateComments(await serviceContext(c, hooks), c.req.valid("json"))),
    )
    .get(
      "/comments/:id",
      requireCapability("comments:moderate"),
      zValidator("param", idParam, invalidInput),
      async (c) => ok(c, await getComment(await serviceContext(c, hooks), c.req.valid("param").id)),
    )
    .patch(
      "/comments/:id",
      requireCapability("comments:moderate"),
      zValidator("param", idParam, invalidInput),
      zValidator("json", commentUpdateSchema, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        return ok(c, await updateComment(ctx, c.req.valid("param").id, c.req.valid("json")))
      },
    )
    .post(
      "/comments/:id/reply",
      requireCapability("comments:moderate"),
      zValidator("param", idParam, invalidInput),
      zValidator("json", commentReplySchema, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        const reply = await replyToComment(ctx, c.req.valid("param").id, c.req.valid("json"))
        return ok(c, reply, 201)
      },
    )
    .post(
      "/entries/:id/comments",
      zValidator("param", idParam, invalidInput),
      zValidator("json", commentSubmitSchema, invalidInput),
      async (c) => {
        const runtime = c.get("waAuth")
        const ip = runtime.platform.clientIp.from(c.req.raw.headers)
        const limited = await authRateLimit(c, "/comments", ip)
        if (limited) return limited
        const ctx = await serviceContext(c, hooks)
        // A cookie session without the CSRF proof comments as a visitor, never as the user.
        const state = await resolveAuth(c)
        if (state?.via === "session" && csrfFailure(c)) ctx.user = null
        const origin = {
          // Salted like the token IP binding; only the hash is stored.
          ipHash: ip ? await sha256Hex(`${await runtime.secret()}:${ip}`) : null,
          userAgent: c.req.header("user-agent")?.slice(0, 255) ?? null,
        }
        const receipt = await submitComment(
          ctx,
          c.req.valid("param").id,
          c.req.valid("json"),
          origin,
        )
        return ok(c, receipt, 201)
      },
    )
}
