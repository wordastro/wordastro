import type { Field } from "@wa/db/schema"
import { msg } from "../msg.ts"
import { ServiceError } from "./context.ts"

type Check = (value: unknown, rules: Record<string, unknown>) => string | null

const isString = (value: unknown): value is string => typeof value === "string"
const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value)

function textRules(value: unknown, rules: Record<string, unknown>): string | null {
  if (!isString(value)) return "must be a string"
  if (isNumber(rules.minLength) && value.length < rules.minLength) return "is too short"
  if (isNumber(rules.maxLength) && value.length > rules.maxLength) return "is too long"
  return null
}

function numberRules(value: unknown, rules: Record<string, unknown>): string | null {
  if (!isNumber(value)) return "must be a number"
  if (isNumber(rules.min) && value < rules.min) return "is below the minimum"
  if (isNumber(rules.max) && value > rules.max) return "is above the maximum"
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

/** Storage shape per field type (docs/03 §3). Unlisted types (json, blocks…) accept any JSON. */
const CHECKS: Record<string, Check> = {
  string: textRules,
  text: textRules,
  slug: (value) =>
    isString(value) && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) ? null : "must be a slug",
  url: (value) => (isString(value) && URL.canParse(value) ? null : "must be a URL"),
  number: numberRules,
  integer: (value, rules) =>
    Number.isInteger(value) ? numberRules(value, rules) : "must be an integer",
  boolean: (value) => (typeof value === "boolean" ? null : "must be a boolean"),
  datetime: (value) =>
    isString(value) && !Number.isNaN(Date.parse(value)) ? null : "must be an ISO date",
  select: (value, rules) => {
    if (!isString(value)) return "must be a string"
    const allowed = optionValues(rules)
    return allowed && !allowed.includes(value) ? "is not an allowed option" : null
  },
  multiSelect: (value, rules) => {
    if (!Array.isArray(value) || !value.every(isString)) return "must be a list of strings"
    const allowed = optionValues(rules)
    return allowed && value.some((item) => !allowed.includes(item))
      ? "has a disallowed option"
      : null
  },
  repeater: (value) => (Array.isArray(value) ? null : "must be a list"),
  blocks: (value) => (Array.isArray(value) ? null : "must be a list"),
  image: (value) => (isString(value) ? null : "must be a media id"),
  file: (value) => (isString(value) ? null : "must be a media id"),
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
      errors[key] = "is not a field of this collection"
      continue
    }
    if (value === null || value === undefined) continue
    const problem = CHECKS[field.type]?.(value, field.validation ?? {})
    if (problem) errors[key] = problem
  }
  for (const field of fields) {
    const value = merged[field.slug]
    if (field.required && (value === undefined || value === null || value === "")) {
      errors[field.slug] ??= "is required"
    }
  }
  if (Object.keys(errors).length > 0) {
    throw new ServiceError(422, "VALIDATION_ERROR", msg("Invalid entry data"), errors)
  }
}
