import { zValidator } from "@hono/zod-validator"
import { Hono } from "hono"
import { z } from "zod"
import { requireCapability } from "../auth/guard.ts"
import type { AuthEnv } from "../auth/runtime.ts"
import {
  createDefinition,
  listDefinitions,
  runPublicDefinitionAction,
} from "../definitions/service.ts"
import type { HookEngine } from "../hooks/engine.ts"
import { msg } from "../msg.ts"
import { fail, ok } from "../responses.ts"
import { ServiceError } from "../services/context.ts"
import { invalidInput, serviceContext } from "./service-context.ts"

const actionParam = z.object({
  pluginId: z.string().min(1).max(64),
  action: z.string().min(1).max(64),
})
const actionBody = z.record(z.string(), z.unknown())
const formBody = z.record(z.string(), z.unknown())

const ACTION_RATE_LIMIT = { limit: 20, windowMs: 60_000 }

function isSameOriginPath(raw: string | null, base: string): raw is string {
  if (!raw?.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return false
  try {
    return new URL(raw, base).origin === new URL(base).origin
  } catch {
    return false
  }
}

/** Definition routes (docs/10 provider.md §3.1, §11, §16); public action route included.
 * The direct version-activate route was removed: admins merge a definition changeset instead. */
export function definitionRoutes(hooks: HookEngine) {
  const admin = requireCapability("settings:manage")
  return new Hono<AuthEnv>()
    .get("/definitions", admin, async (c) =>
      ok(c, await listDefinitions(await serviceContext(c, hooks))),
    )
    .post(
      "/definitions",
      admin,
      zValidator("json", z.record(z.string(), z.unknown()), invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        return ok(c, await createDefinition(ctx, c.req.valid("json")), 201)
      },
    )
    .post(
      "/definitions/:pluginId/actions/:action",
      zValidator("param", actionParam, invalidInput),
      zValidator("json", actionBody, invalidInput),
      async (c) => {
        const platform = c.get("waAuth").platform
        const { pluginId, action } = c.req.valid("param")
        const ip = platform.clientIp.from(c.req.raw.headers)
        const limited = await platform.rateLimiter.limit(
          `definition:${pluginId}:${ip ?? "unknown"}`,
          ACTION_RATE_LIMIT,
        )
        if (!limited.success) {
          return fail(c, 429, { code: "RATE_LIMITED", message: msg("Too many requests") })
        }
        const ctx = await serviceContext(c, hooks)
        const result = await runPublicDefinitionAction(ctx, pluginId, action, c.req.valid("json"))
        return ok(c, result)
      },
    )
    .post(
      "/definitions/:pluginId/actions/:action/form",
      zValidator("param", actionParam, invalidInput),
      async (c, next) => {
        const siteOrigin = new URL(c.get("waAuth").siteUrl ?? c.req.url).origin
        if (c.req.header("origin") !== siteOrigin) {
          return fail(c, 403, {
            code: "CSRF_REJECTED",
            message: msg("Cross-origin request rejected"),
          })
        }
        await next()
      },
      zValidator("form", formBody, (result, c) => {
        if (result.success) return undefined
        const pluginId = c.req.param("pluginId") ?? "unknown"
        return c.redirect(`/#wa-form-${pluginId}-invalid`, 303)
      }),
      async (c) => {
        const platform = c.get("waAuth").platform
        const { pluginId, action } = c.req.valid("param")
        const siteOrigin = new URL(c.get("waAuth").siteUrl ?? c.req.url).origin
        const raw = c.req.valid("form") as Record<string, unknown>
        const returnValue = typeof raw._return === "string" ? raw._return : null
        const destination = isSameOriginPath(returnValue, siteOrigin) ? returnValue : "/"
        const input: Record<string, unknown> = { ...raw }
        delete input._return
        const ip = platform.clientIp.from(c.req.raw.headers)
        const limited = await platform.rateLimiter.limit(
          `definition:${pluginId}:${ip ?? "unknown"}`,
          ACTION_RATE_LIMIT,
        )
        let status: string
        if (!limited.success) {
          status = "limited"
        } else {
          try {
            const ctx = await serviceContext(c, hooks)
            await runPublicDefinitionAction(ctx, pluginId, action, input, { form: true })
            status = "ok"
          } catch (error) {
            if (error instanceof ServiceError) {
              status =
                error.status === 401
                  ? "auth"
                  : error.status === 422
                    ? "invalid"
                    : error.status === 429
                      ? "limited"
                      : "error"
            } else {
              status = "error"
            }
          }
        }
        return c.redirect(`${destination}#wa-form-${pluginId}-${status}`, 303)
      },
    )
}
