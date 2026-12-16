import { zValidator } from "@hono/zod-validator"
import { type Context, Hono } from "hono"
import type { AuthEnv } from "../auth/runtime.ts"
import type { HookEngine } from "../hooks/engine.ts"
import { msg } from "../msg.ts"
import { providerRegistryFor } from "../providers/registry.ts"
import { fail, ok } from "../responses.ts"
import type { ServiceContext } from "../services/context.ts"
import { searchEntries, searchInputSchema } from "../services/search.ts"

const querySchema = searchInputSchema.omit({ collections: true })

/** Search is public, so bad input is a plain 400 instead of the admin 422 envelope. */
function invalidSearch(
  result: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } },
  c: Context,
): Response | undefined {
  if (result.success) return undefined
  const fields: Record<string, string> = {}
  for (const issue of result.error?.issues ?? []) {
    fields[issue.path.map(String).join(".") || "_"] = issue.message
  }
  return fail(c, 400, { code: "VALIDATION_ERROR", message: msg("Invalid request"), fields })
}

/** Public `GET /search` (docs/13 §3); no authentication and no draft results. */
export function searchRoutes(hooks: HookEngine) {
  return new Hono<AuthEnv>().get(
    "/search",
    zValidator("query", querySchema, invalidSearch),
    async (c) => {
      const platform = c.get("waAuth").platform
      const ctx: ServiceContext = {
        platform,
        user: null,
        hooks,
        providers: providerRegistryFor(platform).bind(platform).providers,
      }
      return ok(c, await searchEntries(ctx, c.req.valid("query")))
    },
  )
}
