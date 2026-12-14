// The single source of admin UI languages (docs/01 §8): Lingui, Lunaria and the runtime derive from it.
export interface LocaleDef {
  /** Catalog folder and `<html lang>` value. */
  code: string
  /** English name; the admin shows it through `t()`. */
  label: string
  enabled: boolean
  dir: "ltr" | "rtl"
  /** BCP 47 tag for `Intl` date and number formatting. */
  dateLocale: string
}

export const SOURCE_LOCALE = "en"

export const LOCALES: LocaleDef[] = [
  { code: "en", label: "English", enabled: true, dir: "ltr", dateLocale: "en-US" },
  { code: "tr", label: "Turkish", enabled: true, dir: "ltr", dateLocale: "tr-TR" },
]

export const ENABLED_LOCALES = LOCALES.filter((locale) => locale.enabled)
