import type { Platform } from "@wa/platform"
import type { z } from "zod"
import { can, type OwnedResource } from "../auth/capabilities.ts"
import type { Providers } from "../contracts/index.ts"
import type { HookEngine } from "../hooks/engine.ts"
import type { Actor, Origin } from "../hooks/types.ts"
import { msg } from "../msg.ts"

/** The caller as services see it; built from the auth state, no HTTP types. */
export interface ServiceUser {
  id: string
  role: string
  capabilities: ReadonlySet<string>
  name?: string
  email?: string
}

/** Every service call gets this context (docs/13 §7). */
export interface ServiceContext {
  platform: Platform
  user: ServiceUser | null
  hooks: HookEngine
  /** Provider contracts bound to this request (`email@1`, ...). */
  providers: Providers
  /** Where the change comes from; `api` by default. */
  origin?: Origin
  /** True when the caller is an AI tool or MCP request; AI cannot merge changesets. */
  ai?: boolean
  /** Platform background continuation for this request (Cloudflare `waitUntil`). */
  waitUntil?: (promise: Promise<unknown>) => void
}

/** A business rule failure; routes turn it into the error envelope with `status`. */
export class ServiceError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message)
  }
}

/** Validates input at the service boundary; every caller (HTTP, MCP, CLI) gets the same rules. */
export function parseInput<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input)
  if (result.success) return result.data
  const messages: Record<string, string> = {}
  for (const issue of result.error.issues) messages[issue.path.join(".") || "_"] = issue.message
  throw new ServiceError(422, "VALIDATION_ERROR", msg("Invalid request"), messages)
}

export const notFound = (what: string) => new ServiceError(404, "NOT_FOUND", `${what} not found`)

/** Throws 401 without a user and 403 without the capability (ownership aware). */
export function requireCan(
  ctx: ServiceContext,
  capability: string,
  resource?: OwnedResource,
): ServiceUser {
  if (!ctx.user) throw new ServiceError(401, "UNAUTHENTICATED", msg("Sign in required"))
  if (!can(ctx.user, capability, resource)) {
    throw new ServiceError(403, "FORBIDDEN", `Missing capability: ${capability}`)
  }
  return ctx.user
}

export const ROLE_LEVELS: Record<string, number> = {
  subscriber: 10,
  contributor: 20,
  author: 30,
  editor: 40,
  administrator: 50,
}

/** Hook `actor` (docs/10 sandbox/04 §5.1); custom roles count as subscribers. */
export function actorOf(ctx: ServiceContext): Actor | undefined {
  if (!ctx.user) return undefined
  const source = ctx.origin?.source
  return {
    id: ctx.user.id,
    role: ROLE_LEVELS[ctx.user.role] ?? 10,
    ...(source === "api" || source === "mcp" || source === "visual-editor" ? { source } : {}),
  }
}

/** Signals cache tags to purge (docs/05 §8); the platform Cache subscribes to `cache:invalidate`. */
export function invalidate(ctx: ServiceContext, tags: string[]): Promise<void> {
  return ctx.hooks.run("cache:invalidate", { tags }, { errorPolicy: "continue" })
}

/** SQLite and D1 both report `UNIQUE constraint failed`, possibly wrapped by Drizzle. */
export function isUniqueViolation(error: unknown): boolean {
  for (let current = error; current; current = (current as { cause?: unknown }).cause) {
    if (current instanceof Error && current.message.includes("UNIQUE constraint failed"))
      return true
  }
  return false
}
