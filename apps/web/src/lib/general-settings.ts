// Settings → General (docs/06 §11): field config, defaults and form parsing.
import type { SettingsField } from "@wa/admin/form-types"

const DATE_FORMATS = ["F j, Y", "Y-m-d", "m/d/Y", "d/m/Y"]
const TIME_FORMATS = ["g:i a", "g:i A", "H:i"]
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const GENERAL_KEYS = [
  "blogname",
  "blogdescription",
  "admin_email",
  "timezone_string",
  "date_format",
  "time_format",
  "start_of_week",
] as const

const DEFAULTS: Record<string, unknown> = {
  blogname: "WordAstro",
  timezone_string: "UTC",
  date_format: "F j, Y",
  time_format: "g:i a",
  start_of_week: 1,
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
    { name: "blogname", label: "Site Title", type: "text", value: value("blogname") },
    {
      name: "blogdescription",
      label: "Tagline",
      type: "text",
      value: value("blogdescription"),
      description: "In a few words, explain what this site is about.",
    },
    {
      name: "admin_email",
      label: "Administration Email Address",
      type: "email",
      value: value("admin_email"),
      description: "This address is used for admin purposes.",
    },
    {
      name: "timezone_string",
      label: "Timezone",
      type: "select",
      value: value("timezone_string"),
      options: choices(timezones()),
    },
    {
      name: "date_format",
      label: "Date Format",
      type: "select",
      value: value("date_format"),
      options: choices(DATE_FORMATS),
    },
    {
      name: "time_format",
      label: "Time Format",
      type: "select",
      value: value("time_format"),
      options: choices(TIME_FORMATS),
    },
    {
      name: "start_of_week",
      label: "Week Starts On",
      type: "select",
      value: String(value("start_of_week")),
      options: WEEKDAYS.map((label, index) => ({ value: String(index), label })),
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
  if (text("blogname").length > 200) errors.blogname = "Use at most 200 characters."
  if (text("blogdescription").length > 500) errors.blogdescription = "Use at most 500 characters."
  if (text("admin_email") && !EMAIL.test(text("admin_email"))) {
    errors.admin_email = "Enter a valid email address."
  }
  if (!timezones().includes(text("timezone_string"))) errors.timezone_string = "Choose a timezone."
  if (!DATE_FORMATS.includes(text("date_format"))) errors.date_format = "Choose a date format."
  if (!TIME_FORMATS.includes(text("time_format"))) errors.time_format = "Choose a time format."
  const week = Number(text("start_of_week"))
  if (!Number.isInteger(week) || week < 0 || week > 6) errors.start_of_week = "Choose a day."
  if (Object.keys(errors).length > 0) return { ok: false, errors, raw }
  const values: Record<string, unknown> = {}
  for (const key of GENERAL_KEYS) values[`site:${key}`] = key === "start_of_week" ? week : raw[key]
  return { ok: true, values }
}
