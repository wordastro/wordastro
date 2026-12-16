import type { Context } from "hono"
import { resolveAuth } from "../auth/resolve.ts"
import type { AuthEnv } from "../auth/runtime.ts"
import type { HookEngine } from "../hooks/engine.ts"
import { msg } from "../msg.ts"
import { providerRegistryFor } from "../providers/registry.ts"
import { fail } from "../responses.ts"
import type { ServiceContext } from "../services/context.ts"

function requestWaitUntil(c: Context<AuthEnv>): ((promise: Promise<unknown>) => void) | undefined {
  try {
    const execution = c.executionCtx
    return (promise) => execution.waitUntil(promise)
  } catch {
    return undefined
  }
}

/** Builds the HTTP-free service context from the request (docs/13 §7). */
export async function serviceContext(
  c: Context<AuthEnv>,
  hooks: HookEngine,
): Promise<ServiceContext> {
  const state = await resolveAuth(c)
  const platform = c.get("waAuth").platform
  return {
    platform,
    user: state
      ? {
          id: state.user.id,
          role: state.user.role,
          name: state.user.name,
          email: state.user.email,
          capabilities: state.capabilities,
        }
      : null,
    hooks,
    providers: providerRegistryFor(platform).bind(platform).providers,
    origin: { source: "api" },
    // Bearer tokens are automation (AI/MCP); humans act through cookie sessions.
    ai: state?.via === "token",
    waitUntil: requestWaitUntil(c),
  }
}

/** zValidator hook: a 422 envelope with per-field messages. */
export function invalidInput(
  result: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } },
  c: Context,
): Response | undefined {
  if (result.success) return undefined
  const fields: Record<string, string> = {}
  for (const issue of result.error?.issues ?? []) {
    fields[issue.path.map(String).join(".") || "_"] = issue.message
  }
  return fail(c, 422, { code: "VALIDATION_ERROR", message: msg("Invalid request"), fields })
}
