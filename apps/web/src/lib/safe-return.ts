/** True for a site-relative path that keeps the current origin (blocks `//`, `\` and absolute URLs). */
export function isSameOriginPath(raw: string | null, base?: URL | string): raw is string {
  if (!raw?.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return false
  if (base === undefined) return true
  const origin = new URL(String(base)).origin
  try {
    return new URL(raw, origin).origin === origin
  } catch {
    return false
  }
}

/** A same-origin `return` target for admin forms, excluding API routes. */
export function safeReturn(raw: string | null, base?: URL | string): string {
  return isSameOriginPath(raw, base) && !raw.startsWith("/wa-api") ? raw : ""
}
