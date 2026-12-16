import type { Providers } from "../contracts/index.ts"

// Hook names, event and result types (docs/10-eklenti-sistemi/sandbox/04-hooklar.md §5).

/** Numeric role level (docs/04 §3); `source` names the surface that made the change. */
export interface Actor {
  id: string
  role: number
  source?: "api" | "mcp" | "visual-editor"
}

export type Origin =
  | { source: "api" | "mcp" | "visual-editor" | "scheduler" | "system" }
  | { source: "plugin"; pluginId: string }

export interface ContentItem {
  id: string
  collection: string
  slug: string | null
  status: string
  title: string | null
  data: Record<string, unknown>
}

interface ContentEvent {
  content: ContentItem
  collection: string
}

interface PolicyEvent extends ContentEvent {
  origin: Origin
  actor?: Actor
}

/** `{ cancel: true, reason }` rejects a publication state change (§5.4). */
export interface PolicyDecision {
  cancel: true
  reason: string
}

/** Versioned sandbox result envelope for `content:beforeSave` (§5.3). */
export interface SandboxHookResult {
  __waSandboxHookResult?: true
  __emdashSandboxHookResult?: true
  version: 1
  error: { code: string; reason: string }
}

/** One section of a personal data export, e.g. "Comments" (docs/04 §7). */
export interface PrivacyGroup {
  id: string
  label: string
  items: Record<string, unknown>[]
}

/** Requester of a privacy request; `userId` is set when the email belongs to a user. */
interface PrivacySubject {
  email: string
  userId: string | null
}

export interface HookEvents {
  "content:beforeSave": {
    /** Only the submitted fields on update. */
    content: Record<string, unknown>
    collection: string
    isNew: boolean
    id: string | null
    actor?: Actor
  }
  "content:afterSave": { content: ContentItem; collection: string; isNew: boolean; actor?: Actor }
  "content:beforeDelete": { id: string; collection: string; permanent: false }
  "content:afterDelete": { id: string; collection: string; permanent: boolean }
  "content:beforePublish": PolicyEvent
  "content:beforeUnpublish": PolicyEvent
  "content:afterPublish": ContentEvent
  "content:afterUnpublish": ContentEvent
  "content:afterRestore": ContentEvent
  /** WA internal: cache tags to purge after a write (docs/05 §8). */
  "cache:invalidate": { tags: string[] }
  /** Exporters push their groups into `groups` (docs/04 §7). */
  "privacy:exporters": PrivacySubject & { groups: PrivacyGroup[] }
  /** Erasers add to the counts and may explain kept data in `messages`. */
  "privacy:erasers": PrivacySubject & { removed: number; retained: number; messages: string[] }
}

export type HookName = keyof HookEvents

export interface HookResults {
  "content:beforeSave": Record<string, unknown> | SandboxHookResult | undefined
  "content:beforeDelete": boolean | undefined
  "content:beforePublish": PolicyDecision | undefined
  "content:beforeUnpublish": PolicyDecision | undefined
}

export type HookResult<N extends HookName> = N extends keyof HookResults
  ? HookResults[N]
  : undefined

/** Narrow `ctx` for now; the full `PluginContext` (storage, KV, settings) comes with plugins. */
export interface HookContext {
  pluginId: string
  /** Provider contracts for the current request; absent for bare engine runs. */
  providers?: Providers
}

// biome-ignore lint/suspicious/noConfusingVoidType: a handler may return nothing
type Returned<T> = T | void

export type HookHandler<N extends HookName> = (
  event: HookEvents[N],
  ctx: HookContext,
) => Returned<HookResult<N>> | Promise<Returned<HookResult<N>>>

export type ErrorPolicy = "abort" | "continue"

export interface HookConfig<N extends HookName> {
  priority?: number
  timeout?: number
  errorPolicy?: ErrorPolicy
  handler: HookHandler<N>
}

export type HookDefinitions = { [N in HookName]?: HookHandler<N> | HookConfig<N> }

export interface PluginHooks {
  id: string
  capabilities: readonly string[]
  hooks: HookDefinitions
}

const POLICY = "hooks.content-policy:register"

/** Capability a plugin must declare for the hook to be registered (§3). */
export function requiredCapability(name: HookName): string | null {
  if (name === "content:beforeSave") return "content:write"
  if (name === "content:beforePublish" || name === "content:beforeUnpublish") return POLICY
  if (name.startsWith("content:")) return "content:read"
  return null
}
