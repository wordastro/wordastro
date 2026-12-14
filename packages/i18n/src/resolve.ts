import { ENABLED_LOCALES, SOURCE_LOCALE } from "../locales.ts"

/** An enabled locale code for `tag` (`tr-TR` -> `tr`), or undefined. */
export function matchLocale(tag: string | null | undefined): string | undefined {
  const wanted = tag?.trim().replace("_", "-").toLowerCase()
  if (!wanted) return undefined
  const exact = ENABLED_LOCALES.find((locale) => locale.code.toLowerCase() === wanted)
  if (exact) return exact.code
  const base = wanted.split("-")[0]
  return ENABLED_LOCALES.find((locale) => locale.code.toLowerCase() === base)?.code
}

/** `Accept-Language` tags, highest quality first. */
export function parseAcceptLanguage(header: string | null | undefined): string[] {
  if (!header) return []
  return header
    .split(",")
    .map((part, index) => {
      const [tag = "", ...params] = part.trim().split(";")
      const q = params.find((param) => param.trim().startsWith("q="))
      return { tag: tag.trim(), q: q ? Number(q.trim().slice(2)) : 1, index }
    })
    .filter((item) => item.tag && item.tag !== "*" && item.q > 0)
    .sort((a, b) => b.q - a.q || a.index - b.index)
    .map((item) => item.tag)
}

export interface LocaleSources {
  /** The user's `locale` meta; empty means "site default". */
  user?: string | null
  /** The `site:locale` option. */
  site?: string | null
  acceptLanguage?: string | null
}

/** Admin language: user meta, then the site language, then `Accept-Language`, then English. */
export function resolveLocale(sources: LocaleSources): string {
  return (
    matchLocale(sources.user) ??
    matchLocale(sources.site) ??
    parseAcceptLanguage(sources.acceptLanguage).map(matchLocale).find(Boolean) ??
    SOURCE_LOCALE
  )
}
