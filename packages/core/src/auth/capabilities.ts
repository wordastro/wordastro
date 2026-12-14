// Roles and capabilities (docs/04 §3-§4). Code always checks a capability, never a role.

export const BUILTIN_ROLES = [
  "subscriber",
  "contributor",
  "author",
  "editor",
  "administrator",
] as const
export type BuiltinRole = (typeof BUILTIN_ROLES)[number]

const subscriber = ["content:read"]

const contributor = [
  ...subscriber,
  "content:read_drafts",
  "content:create",
  "content:edit_own",
  "taxonomies:assign",
  "mcp:connect",
]

const author = [
  ...contributor,
  "content:publish_own",
  "content:edit_published",
  "media:upload",
  "ai:use",
]

const editor = [
  ...author,
  "content:edit_others",
  "content:publish_others",
  "content:delete_others",
  "content:read_private",
  "media:edit_others",
  "taxonomies:manage",
  "comments:moderate",
  "menus:manage",
  "widgets:manage",
  "patterns:manage",
  "bylines:manage",
]

const administrator = [
  ...editor,
  "content:delete_permanent",
  "theme:edit_styles",
  "schema:manage",
  "settings:manage",
  "users:list",
  "users:create",
  "users:edit",
  "users:delete",
  "users:promote",
  "plugins:manage",
  "plugins:install",
  "themes:manage",
  "components:push",
  "tools:import",
  "tools:export",
  "tools:privacy",
  "ai:build",
]

export const ROLE_CAPABILITIES: Record<BuiltinRole, readonly string[]> = {
  subscriber,
  contributor,
  author,
  editor,
  administrator,
}

export interface CapabilitySubject {
  id: string
  capabilities: ReadonlySet<string>
}

export interface OwnedResource {
  authorId?: string | null
}

/** Capabilities that may only touch the subject's own resources. */
const OWN_ONLY = new Set(["content:edit_own", "content:publish_own"])

/** On someone else's resource these also need the matching `_others` capability. */
const OTHERS_REQUIRED: Record<string, string> = {
  "content:edit_published": "content:edit_others",
}

/**
 * Checks one capability. With a resource, `_own` capabilities only match the
 * subject's own resource and `_others` capabilities fall back to `_own` on it.
 */
export function can(
  subject: CapabilitySubject | null | undefined,
  capability: string,
  resource?: OwnedResource,
): boolean {
  if (!subject) return false
  const caps = subject.capabilities
  const owned = resource ? resource.authorId === subject.id : true
  if (resource && !owned) {
    if (OWN_ONLY.has(capability)) return false
    const extra = OTHERS_REQUIRED[capability]
    if (extra && !caps.has(extra)) return false
  }
  if (caps.has(capability)) return true
  if (resource && owned && capability.endsWith("_others")) {
    return caps.has(capability.replace(/_others$/, "_own"))
  }
  return false
}

/** Application password scopes (docs/04 §5); `full` means every capability of the user. */
export const TOKEN_SCOPES = [
  "content",
  "media",
  "appearance",
  "plugins",
  "cache",
  "seo",
  "settings",
  "users",
  "full",
] as const
export type TokenScope = (typeof TOKEN_SCOPES)[number]

const SCOPE_PREFIXES: Record<Exclude<TokenScope, "full">, readonly string[]> = {
  content: ["content:", "taxonomies:", "comments:", "bylines:"],
  media: ["media:"],
  appearance: ["menus:", "widgets:", "patterns:", "theme:", "themes:", "components:"],
  plugins: ["plugins:"],
  cache: ["cache:"],
  seo: ["seo:"],
  settings: ["settings:", "schema:", "tools:"],
  users: ["users:"],
}

/** Effective token permission = token scope ∩ the user's role (docs/04 §5). */
export function scopeCapabilities(
  roleCapabilities: Iterable<string>,
  scopes: readonly string[],
): Set<string> {
  const all = [...roleCapabilities]
  if (scopes.includes("full")) return new Set(all)
  const prefixes = scopes.flatMap(
    (scope) => SCOPE_PREFIXES[scope as Exclude<TokenScope, "full">] ?? [],
  )
  return new Set(all.filter((cap) => prefixes.some((prefix) => cap.startsWith(prefix))))
}
