import { zValidator } from "@hono/zod-validator"
import { auditLog, nowIso, ulid } from "@wa/db"
import { Hono } from "hono"
import { z } from "zod"
import { requireCapability } from "../auth/guard.ts"
import type { AuthEnv } from "../auth/runtime.ts"
import { proposeChangeset } from "../changesets/propose.ts"
import { providerRegisterPayloadSchema } from "../changesets/provider-register.ts"
import { ProviderError } from "../contracts/types.ts"
import type { HookEngine } from "../hooks/engine.ts"
import { verifyCallbackToken } from "../providers/callback-token.ts"
import { listProviderOutbox, providerOutboxListSchema } from "../providers/outbox-list.ts"
import { fail, ok } from "../responses.ts"
import { listProviders } from "../services/providers.ts"
import { invalidInput, serviceContext } from "./service-context.ts"

const selectBody = z.object({ providerId: z.string().trim().min(1).max(100) })
const contractParam = z.object({ contract: z.string().min(1).max(100) })
const callbackBody = z.object({
  action: z.string().trim().min(1).max(100),
  data: z.unknown().optional(),
})

function bearerToken(header: string | undefined): string | null {
  if (!header) return null
  const match = /^Bearer\s+(.+)$/i.exec(header.trim())
  return match?.[1]?.trim() || null
}

/** Provider registry routes (docs/10 provider.md §16); admin only, plus remote callback. */
export function providerRoutes(hooks: HookEngine) {
  return new Hono<AuthEnv>()
    .post("/providers/callback", zValidator("json", callbackBody, invalidInput), async (c) => {
      const token = bearerToken(c.req.header("authorization"))
      if (!token) {
        return fail(c, 401, { code: "UNAUTHENTICATED", message: "Sign in required" })
      }
      const platform = c.get("waAuth").platform
      let payload: Awaited<ReturnType<typeof verifyCallbackToken>>
      try {
        const key = await platform.secrets.activeEncryptionKey()
        payload = await verifyCallbackToken(key, token)
      } catch (error) {
        if (error instanceof ProviderError) {
          return fail(c, 401, { code: error.code, message: error.message })
        }
        return fail(c, 401, {
          code: "PROVIDER_SIGNATURE_INVALID",
          message: "Invalid callback token",
        })
      }
      const { action, data } = c.req.valid("json")
      if (action !== "log") {
        return fail(c, 400, { code: "VALIDATION_ERROR", message: `Unknown action: ${action}` })
      }
      if (!payload.permissions.includes(action)) {
        return fail(c, 403, { code: "FORBIDDEN", message: `Missing permission: ${action}` })
      }
      const now = nowIso()
      await platform.db.client.insert(auditLog).values({
        id: ulid(),
        action: "provider.callback.log",
        objectKind: "provider",
        objectId: payload.pid,
        meta: { action, pid: payload.pid, data: data ?? null },
        at: now,
        createdAt: now,
        updatedAt: now,
      })
      return ok(c, { logged: true })
    })
    .post(
      "/providers/remote",
      zValidator("json", providerRegisterPayloadSchema, invalidInput),
      requireCapability("settings:manage"),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        return ok(
          c,
          await proposeChangeset(ctx, {
            kind: "provider_register",
            payload: c.req.valid("json"),
            source: ctx.ai ? "ai" : "user",
          }),
          201,
        )
      },
    )
    .get("/providers", requireCapability("settings:manage"), async (c) =>
      ok(c, await listProviders(await serviceContext(c, hooks))),
    )
    .get(
      "/providers/outbox",
      requireCapability("settings:manage"),
      zValidator("query", providerOutboxListSchema, invalidInput),
      async (c) =>
        ok(c, await listProviderOutbox(await serviceContext(c, hooks), c.req.valid("query"))),
    )
    .post(
      "/providers/:contract/select",
      requireCapability("settings:manage"),
      zValidator("param", contractParam, invalidInput),
      zValidator("json", selectBody, invalidInput),
      async (c) => {
        const ctx = await serviceContext(c, hooks)
        const { contract } = c.req.valid("param")
        const { providerId } = c.req.valid("json")
        return ok(
          c,
          await proposeChangeset(ctx, {
            kind: "provider_select",
            target: contract,
            payload: { contract, providerId },
            source: ctx.ai ? "ai" : "user",
          }),
        )
      },
    )
}
