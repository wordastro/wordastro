import type { Providers } from "../contracts/index.ts"
import { ContentSaveRejectedError } from "./results.ts"
import {
  type ErrorPolicy,
  type HookConfig,
  type HookEvents,
  type HookHandler,
  type HookName,
  type HookResult,
  type PluginHooks,
  requiredCapability,
} from "./types.ts"

const DEFAULT_PRIORITY = 100
const DEFAULT_TIMEOUT = 5_000

/** Raised when a handler fails under the `abort` policy; the cause is never shown to users. */
export class HookError extends Error {
  readonly code: "CONTENT_HOOK_ERROR" | "HOOK_TIMEOUT"
  readonly pluginId: string
  readonly hook: HookName

  constructor(code: HookError["code"], hook: HookName, pluginId: string, cause: unknown) {
    super(`Hook ${hook} of plugin "${pluginId}" failed`, { cause })
    this.code = code
    this.hook = hook
    this.pluginId = pluginId
  }
}

interface Registered {
  pluginId: string
  priority: number
  timeout: number
  errorPolicy?: ErrorPolicy
  order: number
  handler: HookHandler<HookName>
}

export interface RunOptions<N extends HookName> {
  /** Sees each handler's result in order; throwing here stops the run and is not policy-handled. */
  onResult?: (result: HookResult<N> | undefined, pluginId: string) => void
  /** Hook-specific rule that beats `errorPolicy` (e.g. `content:beforeDelete` always continues). */
  errorPolicy?: ErrorPolicy
  /** Provider contracts passed to hook handlers as `ctx.providers`. */
  providers?: Providers
  /** Logs only the error name, not its message (privacy hooks: the message may hold personal data). */
  redactErrors?: boolean
}

export interface HookLogger {
  warn(message: string): void
  error(message: string): void
}

function defaultPolicy(name: HookName): ErrorPolicy {
  return name.split(":")[1]?.startsWith("before") ? "abort" : "continue"
}

class TimeoutError extends Error {}

async function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new TimeoutError(`timed out after ${ms} ms`)), ms)
  })
  try {
    return await Promise.race([work, limit])
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Host hook pipeline (docs/10 sandbox/04 §2, §11-§13): lower priority first,
 * then registration order; every handler runs sequentially with a time limit.
 * shortcut: handlers run in-process; the Phase 6 sandbox runner registers a handler that forwards to the isolate.
 * shortcut: `dependencies` and `exclusive` are not implemented yet, add them with the plugin loader.
 */
export class HookEngine {
  private readonly handlers = new Map<HookName, Registered[]>()
  private order = 0

  private readonly log: HookLogger

  constructor(log: HookLogger = console) {
    this.log = log
  }

  /** Registers a plugin's declared hooks; a hook without its capability is skipped (§3). */
  register(plugin: PluginHooks): void {
    for (const [name, definition] of Object.entries(plugin.hooks) as [
      HookName,
      HookHandler<HookName> | HookConfig<HookName>,
    ][]) {
      const capability = requiredCapability(name)
      if (capability && !plugin.capabilities.includes(capability)) {
        this.log.warn(
          `[hooks] Plugin "${plugin.id}" declares ${name} hook without ${capability} capability — skipping`,
        )
        continue
      }
      const config = typeof definition === "function" ? { handler: definition } : definition
      const list = this.handlers.get(name) ?? []
      list.push({
        pluginId: plugin.id,
        priority: config.priority ?? DEFAULT_PRIORITY,
        timeout: config.timeout ?? DEFAULT_TIMEOUT,
        errorPolicy: config.errorPolicy,
        order: this.order++,
        handler: config.handler,
      })
      list.sort((a, b) => a.priority - b.priority || a.order - b.order)
      this.handlers.set(name, list)
    }
  }

  has(name: HookName): boolean {
    return (this.handlers.get(name)?.length ?? 0) > 0
  }

  /** Runs every handler of `name` in order. Handlers may mutate the shared `event`. */
  async run<N extends HookName>(
    name: N,
    event: HookEvents[N],
    options: RunOptions<N> = {},
  ): Promise<void> {
    for (const entry of this.handlers.get(name) ?? []) {
      let result: HookResult<N> | undefined
      try {
        const work = Promise.resolve(
          entry.handler(event, {
            pluginId: entry.pluginId,
            ...(options.providers ? { providers: options.providers } : {}),
          }),
        )
        result = (await withTimeout(work, entry.timeout)) as HookResult<N> | undefined
      } catch (error) {
        if (error instanceof ContentSaveRejectedError) {
          error.pluginId ??= entry.pluginId
          throw error
        }
        const policy = options.errorPolicy ?? entry.errorPolicy ?? defaultPolicy(name)
        const code = error instanceof TimeoutError ? "HOOK_TIMEOUT" : "CONTENT_HOOK_ERROR"
        const message = options.redactErrors
          ? error instanceof Error
            ? error.name
            : typeof error
          : error instanceof Error
            ? error.message
            : String(error)
        this.log.error(`[hooks] Plugin "${entry.pluginId}" ${name} failed (${code}): ${message}`)
        if (policy === "abort") throw new HookError(code, name, entry.pluginId, error)
        continue
      }
      options.onResult?.(result, entry.pluginId)
    }
  }
}
