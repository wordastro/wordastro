import type { Field } from "@wa/db/schema"
import { msg } from "../msg.ts"
import { ServiceError } from "./context.ts"

type Check = (value: unknown, rules: Record<string, unknown>) => string | null

const isString = (value: unknown): value is string => typeof value === "string"
const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value)

function textRules(value: unknown, rules: Record<string, unknown>): string | null {
  if (!isString(value)) return msg("must be a string")
  if (isNumber(rules.minLength) && value.length < rules.minLength) return msg("is too short")
  if (isNumber(rules.maxLength) && value.length > rules.maxLength) return msg("is too long")
  return null
}

function numberRules(value: unknown, rules: Record<string, unknown>): string | null {
  if (!isNumber(value)) return msg("must be a number")
  if (isNumber(rules.min) && value < rules.min) return msg("is below the minimum")
  if (isNumber(rules.max) && value > rules.max) return msg("is above the maximum")
  return null
}

function optionValues(rules: Record<string, unknown>): string[] | null {
  if (!Array.isArray(rules.options)) return null
  return rules.options.map((option) =>
    typeof option === "object" && option !== null
      ? String((option as { value?: unknown }).value)
      : String(option),
  )
}

function chooseRules(value: unknown, rules: Record<string, unknown>): string | null {
  if (!isString(value)) return msg("must be a string")
  const allowed = optionValues(rules)
  return allowed && !allowed.includes(value) ? msg("is not an allowed option") : null
}

const stringList = (value: unknown) =>
  Array.isArray(value) && value.every(isString) ? null : msg("must be a list of strings")

const isoDate = (value: unknown) =>
  isString(value) && !Number.isNaN(Date.parse(value)) ? null : msg("must be an ISO date")

const safeLink = (value: unknown) =>
  isString(value) &&
  (/^\/(?!\/)/.test(value) ||
    value.startsWith("#") ||
    (/^(https?:|mailto:|tel:)/i.test(value) && URL.canParse(value)))

/** Storage shape per field type (docs/03 §3, docs/11 custom fields). Unlisted types accept JSON. */
const CHECKS: Record<string, Check> = {
  string: textRules,
  text: textRules,
  textarea: textRules,
  password: textRules,
  markdown: (value) => (isString(value) ? null : msg("must be a string")),
  richText: (value) =>
    isString(value) || Array.isArray(value) ? null : msg("must be text or a block list"),
  slug: (value) =>
    isString(value) && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) ? null : msg("must be a slug"),
  url: (value) => (isString(value) && URL.canParse(value) ? null : msg("must be a URL")),
  email: (value) =>
    isString(value) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
      ? null
      : msg("must be an email address"),
  oembed: (value) => (isString(value) && URL.canParse(value) ? null : msg("must be a URL")),
  number: numberRules,
  range: numberRules,
  integer: (value, rules) =>
    Number.isInteger(value) ? numberRules(value, rules) : msg("must be an integer"),
  boolean: (value) => (typeof value === "boolean" ? null : msg("must be a boolean")),
  trueFalse: (value) => (typeof value === "boolean" ? null : msg("must be a boolean")),
  datetime: isoDate,
  date: (value) =>
    isString(value) && /^\d{4}-\d{2}-\d{2}$/.test(value) ? null : msg("must be a date"),
  datePicker: (value) =>
    isString(value) && /^\d{4}-\d{2}-\d{2}$/.test(value) ? null : msg("must be a date"),
  dateTimePicker: isoDate,
  time: (value) =>
    isString(value) && /^\d{2}:\d{2}(?::\d{2})?$/.test(value) ? null : msg("must be a time"),
  timePicker: (value) =>
    isString(value) && /^\d{2}:\d{2}(?::\d{2})?$/.test(value) ? null : msg("must be a time"),
  colorPicker: (value) =>
    isString(value) && /^#[0-9a-f]{3}(?:[0-9a-f]{3})?(?:[0-9a-f]{2})?$/i.test(value)
      ? null
      : msg("must be a hex color"),
  select: chooseRules,
  radio: chooseRules,
  buttonGroup: chooseRules,
  multiSelect: (value, rules) => {
    if (!Array.isArray(value) || !value.every(isString)) return msg("must be a list of strings")
    const allowed = optionValues(rules)
    return allowed && value.some((item) => !allowed.includes(item))
      ? msg("has a disallowed option")
      : null
  },
  checkbox: stringList,
  gallery: stringList,
  relationship: stringList,
  taxonomy: (value) => (isString(value) || Array.isArray(value) ? null : msg("must be a term id")),
  repeater: (value) => (Array.isArray(value) ? null : msg("must be a list")),
  flexibleContent: (value) => (Array.isArray(value) ? null : msg("must be a list")),
  blocks: (value) => (Array.isArray(value) ? null : msg("must be a list")),
  image: (value) => (isString(value) ? null : msg("must be a media id")),
  file: (value) => (isString(value) ? null : msg("must be a media id")),
  postObject: (value) => (isString(value) ? null : msg("must be an entry id")),
  pageLink: (value) => (isString(value) ? null : msg("must be an entry id")),
  user: (value) => (isString(value) || Array.isArray(value) ? null : msg("must be a user id")),
  link: (value) =>
    safeLink(value) ||
    (typeof value === "object" && value !== null && safeLink((value as { url?: unknown }).url))
      ? null
      : msg("must be a URL or link object"),
  group: (value) =>
    typeof value === "object" && value !== null && !Array.isArray(value)
      ? null
      : msg("must be an object"),
  clone: (value) =>
    typeof value === "object" && value !== null && !Array.isArray(value)
      ? null
      : msg("must be an object"),
  map: (value) =>
    typeof value === "object" && value !== null && !Array.isArray(value)
      ? null
      : msg("must be an object"),
}

/**
 * Validates submitted `data` against the collection's fields; unknown keys are
 * rejected. `required` is checked on `merged` (stored + submitted) so partial
 * updates pass and keys of removed fields left in stored data do not fail.
 */
export function validateData(
  fields: Field[],
  data: Record<string, unknown>,
  merged: Record<string, unknown> = data,
): void {
  const errors: Record<string, string> = {}
  const known = new Map(fields.map((field) => [field.slug, field]))
  for (const [key, value] of Object.entries(data)) {
    const field = known.get(key)
    if (!field) {
      errors[key] = msg("is not a field of this collection")
      continue
    }
    if (value === null || value === undefined) continue
    const problem = CHECKS[field.type]?.(value, field.validation ?? {})
    if (problem) errors[key] = problem
  }
  for (const field of fields) {
    const value = merged[field.slug]
    if (field.required && (value === undefined || value === null || value === "")) {
      errors[field.slug] ??= msg("is required")
    }
  }
  if (Object.keys(errors).length > 0) {
    throw new ServiceError(422, "VALIDATION_ERROR", msg("Invalid entry data"), errors)
  }
}
