// Content hook points with their hook-specific rules (docs/10 sandbox/04 §5, §12).
import { HookError } from "../hooks/engine.ts"
import { ContentSaveRejectedError, readPolicyResult, readSaveResult } from "../hooks/results.ts"
import type { HookEvents } from "../hooks/types.ts"
import { type ServiceContext, ServiceError } from "./context.ts"

function hookFailure(error: unknown): never {
  if (error instanceof ContentSaveRejectedError) {
    throw new ServiceError(422, "SAVE_REJECTED", `${error.pluginId ?? "plugin"}: ${error.reason}`)
  }
  if (error instanceof HookError) {
    // The exception text stays in the server log, never in the response.
    throw new ServiceError(500, error.code, `A plugin hook failed (${error.pluginId})`)
  }
  throw error
}

const invalidResult = (pluginId: string) =>
  new ServiceError(500, "CONTENT_HOOK_ERROR", `A plugin hook failed (${pluginId})`)

/** Runs `content:beforeSave` as a filter chain and returns the final content. */
export async function beforeSave(
  ctx: ServiceContext,
  event: HookEvents["content:beforeSave"],
): Promise<Record<string, unknown>> {
  try {
    await ctx.hooks.run("content:beforeSave", event, {
      providers: ctx.providers,
      onResult(result, pluginId) {
        const outcome = readSaveResult(result)
        if (outcome.kind === "content") event.content = outcome.content
        if (outcome.kind === "rejected") {
          throw new ServiceError(422, "SAVE_REJECTED", `${pluginId}: ${outcome.reason}`)
        }
        if (outcome.kind === "invalid") throw invalidResult(pluginId)
      },
    })
  } catch (error) {
    hookFailure(error)
  }
  return event.content
}

type PolicyHook = "content:beforePublish" | "content:beforeUnpublish"

/** Policy hooks: `{ cancel, reason }` rejects with `rejectCode`; errors and invalid results abort. */
export async function policy(
  ctx: ServiceContext,
  name: PolicyHook,
  event: HookEvents[PolicyHook],
  rejectCode: "PUBLISH_REJECTED" | "UNPUBLISH_REJECTED",
): Promise<void> {
  try {
    await ctx.hooks.run(name, event, {
      providers: ctx.providers,
      onResult(result, pluginId) {
        const outcome = readPolicyResult(result)
        if (outcome.kind === "cancel") throw new ServiceError(422, rejectCode, outcome.reason)
        if (outcome.kind === "invalid") throw invalidResult(pluginId)
      },
    })
  } catch (error) {
    hookFailure(error)
  }
}

/** `content:beforeDelete`: `false` cancels; a throwing handler is logged and the delete goes on. */
export async function beforeDelete(
  ctx: ServiceContext,
  event: HookEvents["content:beforeDelete"],
): Promise<boolean> {
  let allowed = true
  await ctx.hooks.run("content:beforeDelete", event, {
    errorPolicy: "continue",
    providers: ctx.providers,
    onResult(result) {
      if (result === false) allowed = false
    },
  })
  return allowed
}

type AfterHook =
  | "content:afterSave"
  | "content:afterDelete"
  | "content:afterPublish"
  | "content:afterUnpublish"
  | "content:afterRestore"

/** `after*` hooks: failures are logged by the engine and never undo the write. */
export function after<N extends AfterHook>(
  ctx: ServiceContext,
  name: N,
  event: HookEvents[N],
): Promise<void> {
  return ctx.hooks.run(name, event, { errorPolicy: "continue", providers: ctx.providers })
}
