// Redirect matching shared by the admin service and the site runtime (docs/11 seo §9).
// Rules are matched against the request pathname, in order: exact equality first, then the
// pattern kinds (`contains`, `startsWith`, `endsWith`, `regex`). No rule runs twice per request.

export const REDIRECT_MATCHES = ["exact", "contains", "startsWith", "endsWith", "regex"] as const
export const REDIRECT_CODES = [301, 302, 307, 410, 451] as const
export type RedirectMatch = (typeof REDIRECT_MATCHES)[number]
export type RedirectCode = (typeof REDIRECT_CODES)[number]

export interface RedirectRule {
  source: string
  target: string | null
  match: string
  code: number
  enabled?: boolean
}

export interface RedirectHit {
  location: string
  status: number
}

/** Guards against the most obvious catastrophic-backtracking shapes; the source is also ≤256. */
export function safeRedirectRegex(source: string): RegExp | null {
  if (source.length > 256) return null
  if (/(?:\([^)]*[+*][^)]*\)|\[[^\]]*[+*][^\]]*\])[+*]/.test(source)) return null
  try {
    return new RegExp(source)
  } catch {
    return null
  }
}

/** Returns the destination and status for a path, or null when the rule does not apply. */
export function matchRedirect(rule: RedirectRule, path: string): RedirectHit | null {
  if (rule.enabled === false) return null
  let matched = false
  let groups: RegExpExecArray | null = null
  switch (rule.match) {
    case "exact":
      matched = path === rule.source
      break
    case "contains":
      matched = path.includes(rule.source)
      break
    case "startsWith":
      matched = path.startsWith(rule.source)
      break
    case "endsWith":
      matched = path.endsWith(rule.source)
      break
    case "regex": {
      const pattern = safeRedirectRegex(rule.source)
      groups = pattern ? pattern.exec(path) : null
      matched = groups !== null
      break
    }
    default:
      matched = false
  }
  if (!matched) return null
  if (rule.code === 410 || rule.code === 451 || !rule.target) {
    return { location: "", status: rule.code }
  }
  let location = rule.target
  if (groups) {
    location = location.replace(/\$(\d+)/g, (_, index: string) => groups?.[Number(index)] ?? "")
  }
  return { location, status: rule.code }
}

/** Sorts exact rules ahead of patterns so the O(1) hit wins. */
export function orderRedirects<T extends { match: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => Number(a.match !== "exact") - Number(b.match !== "exact"))
}
