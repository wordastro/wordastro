// Admin UI translations (docs/01 §8): compiled Lingui catalogs are plain imported modules, so
// both the Node and the Cloudflare build work without reading files at runtime.
import { type I18n, setupI18n } from "@lingui/core"
import { messages as en } from "../locales/en/messages.ts"
import { messages as tr } from "../locales/tr/messages.ts"
import { LOCALES, SOURCE_LOCALE } from "../locales.ts"
import { translateBuiltIn } from "./errors.ts"

export { ENABLED_LOCALES, LOCALES, type LocaleDef, SOURCE_LOCALE } from "../locales.ts"
export { matchLocale, parseAcceptLanguage, resolveLocale } from "./resolve.ts"

export type MessageValues = Record<string, unknown>

export interface WaI18n {
  locale: string
  dir: "ltr" | "rtl"
  dateLocale: string
  /**
   * Translates English source text; ICU placeholders such as `{count}` take `values`. Service and
   * zod validation messages outside the catalog go through the built-in error templates.
   */
  t: (message: string, values?: MessageValues) => string
}

const CATALOGS: Record<string, I18n["messages"]> = { en, tr }
const cache = new Map<string, WaI18n>()

const fill = (message: string, values?: MessageValues) =>
  values
    ? message.replace(/\{(\w+)\}/g, (all, key: string) =>
        key in values ? String(values[key]) : all,
      )
    : message

export { msg } from "./msg.ts"

/** An i18n instance for `locale`; unknown codes get English. Instances are cached and stateless. */
export function createI18n(locale: string): WaI18n {
  const def =
    LOCALES.find((item) => item.code === locale && item.enabled) ??
    LOCALES.find((item) => item.code === SOURCE_LOCALE)
  if (!def) throw new Error("The source locale is missing from locales.ts")
  const hit = cache.get(def.code)
  if (hit) return hit
  const catalog = CATALOGS[def.code] ?? {}
  const i18n = setupI18n({ locale: def.code, messages: { [def.code]: catalog } })
  const made: WaI18n = {
    locale: def.code,
    dir: def.dir,
    dateLocale: def.dateLocale,
    // Text outside the catalog (labels from data, not yet extracted) is returned as is,
    // so Lingui never compiles or warns about it at runtime.
    t: (message, values) => {
      if (Object.hasOwn(catalog, message)) return i18n._(message, values)
      return (!values && translateBuiltIn(message, made.t)) || fill(message, values)
    },
  }
  cache.set(def.code, made)
  return made
}

/** The request's admin i18n (set by the admin guard in `locals.waI18n`), or English. */
export function i18nOf(locals: object): WaI18n {
  const value = (locals as { waI18n?: WaI18n }).waI18n
  return value ?? createI18n(SOURCE_LOCALE)
}
