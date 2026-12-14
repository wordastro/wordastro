// Settings → General (docs/06 §11): field config, defaults and form parsing.
import type { SettingsField } from "@wa/admin/form-types"
import { msg } from "@wa/i18n"

const DATE_FORMATS = ["F j, Y", "Y-m-d", "m/d/Y", "d/m/Y", "custom"]
const TIME_FORMATS = ["g:i a", "g:i A", "H:i", "custom"]
const LOCALES = [
  ["en", msg("English")],
  ["tr", msg("Turkish")],
  ["de", msg("German")],
  ["fr", msg("French")],
  ["es", msg("Spanish")],
  ["it", msg("Italian")],
  ["pt", msg("Portuguese")],
  ["nl", msg("Dutch")],
  ["pl", msg("Polish")],
  ["ru", msg("Russian")],
  ["ar", msg("Arabic")],
  ["ja", msg("Japanese")],
  ["ko", msg("Korean")],
  ["zh-CN", msg("Chinese (Simplified)")],
  ["hi", msg("Hindi")],
] as const
const WEEKDAYS = [
  msg("Sunday"),
  msg("Monday"),
  msg("Tuesday"),
  msg("Wednesday"),
  msg("Thursday"),
  msg("Friday"),
  msg("Saturday"),
]
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const GENERAL_KEYS = [
  "blogname",
  "blogdescription",
  "admin_email",
  "timezone_string",
  "date_format",
  "date_format_custom",
  "time_format",
  "time_format_custom",
  "start_of_week",
  "locale",
] as const

const DEFAULTS: Record<string, unknown> = {
  blogname: "WordAstro",
  timezone_string: "UTC",
  date_format: "F j, Y",
  date_format_custom: "",
  time_format: "g:i a",
  time_format_custom: "",
  start_of_week: 1,
  locale: "en",
}

function timezones(): string[] {
  const zones =
    typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : []
  return zones.includes("UTC") ? zones : ["UTC", ...zones]
}

const choices = (values: string[]) => values.map((value) => ({ value, label: value }))

/** The form fields filled from stored `site:*` values (prefix stripped). */
export function generalFields(values: Record<string, unknown>): SettingsField[] {
  const value = (key: string) => values[key] ?? DEFAULTS[key]
  return [
    { name: "blogname", label: msg("Site Title"), type: "text", value: value("blogname") },
    {
      name: "blogdescription",
      label: msg("Tagline"),
      type: "text",
      value: value("blogdescription"),
      description: msg("In a few words, explain what this site is about."),
    },
    {
      name: "admin_email",
      label: msg("Administration Email Address"),
      type: "email",
      value: value("admin_email"),
      description: msg("This address is used for admin purposes."),
    },
    {
      name: "timezone_string",
      label: msg("Timezone"),
      type: "select",
      value: value("timezone_string"),
      options: choices(timezones()),
    },
    {
      name: "date_format",
      label: msg("Date Format"),
      type: "select",
      value: value("date_format"),
      options: choices(DATE_FORMATS),
    },
    {
      name: "date_format_custom",
      label: msg("Custom Date Format"),
      type: "text",
      value: value("date_format_custom"),
      description: msg("PHP date letters; used when Date Format is Custom."),
    },
    {
      name: "time_format",
      label: msg("Time Format"),
      type: "select",
      value: value("time_format"),
      options: choices(TIME_FORMATS),
    },
    {
      name: "time_format_custom",
      label: msg("Custom Time Format"),
      type: "text",
      value: value("time_format_custom"),
      description: msg("PHP time letters; used when Time Format is Custom."),
    },
    {
      name: "start_of_week",
      label: msg("Week Starts On"),
      type: "select",
      value: String(value("start_of_week")),
      options: WEEKDAYS.map((label, index) => ({ value: String(index), label })),
    },
    {
      name: "locale",
      label: msg("Site Language"),
      type: "select",
      value: value("locale"),
      options: LOCALES.map(([code, label]) => ({ value: code, label })),
    },
  ]
}

/** Validates the posted form; returns `site:*` values or per-field errors. */
export function parseGeneral(
  form: FormData,
):
  | { ok: true; values: Record<string, unknown> }
  | { ok: false; errors: Record<string, string>; raw: Record<string, unknown> } {
  const raw: Record<string, unknown> = {}
  for (const key of GENERAL_KEYS) raw[key] = String(form.get(key) ?? "").trim()
  const errors: Record<string, string> = {}
  const text = (key: string) => raw[key] as string
  if (text("blogname").length > 200) errors.blogname = msg("Use at most 200 characters.")
  if (text("blogdescription").length > 500)
    errors.blogdescription = msg("Use at most 500 characters.")
  if (text("admin_email") && !EMAIL.test(text("admin_email"))) {
    errors.admin_email = msg("Enter a valid email address.")
  }
  if (!timezones().includes(text("timezone_string")))
    errors.timezone_string = msg("Choose a timezone.")
  if (!DATE_FORMATS.includes(text("date_format"))) errors.date_format = msg("Choose a date format.")
  if (text("date_format_custom").length > 100)
    errors.date_format_custom = msg("Use at most 100 characters.")
  if (text("date_format") === "custom" && !text("date_format_custom")) {
    errors.date_format_custom = msg("Enter a custom date format.")
  }
  if (!TIME_FORMATS.includes(text("time_format"))) errors.time_format = msg("Choose a time format.")
  if (text("time_format_custom").length > 100)
    errors.time_format_custom = msg("Use at most 100 characters.")
  if (text("time_format") === "custom" && !text("time_format_custom")) {
    errors.time_format_custom = msg("Enter a custom time format.")
  }
  const week = Number(text("start_of_week"))
  if (!Number.isInteger(week) || week < 0 || week > 6) errors.start_of_week = msg("Choose a day.")
  if (!LOCALES.some(([code]) => code === text("locale"))) errors.locale = msg("Choose a language.")
  if (Object.keys(errors).length > 0) return { ok: false, errors, raw }
  const values: Record<string, unknown> = {}
  for (const key of GENERAL_KEYS) values[`site:${key}`] = key === "start_of_week" ? week : raw[key]
  return { ok: true, values }
}
