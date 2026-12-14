// "Additional CSS class(es)" validator (docs/08 §4): only Tailwind classes, and any arbitrary
// value or property inside them must also pass the free-value validator (§6).
import { ALLOWED_PROPERTIES } from "./allowed-properties"
import { ALLOWED_VAR, isSafeValue, type ValidateOptions } from "./validate"

/** Anything that can tell whether Tailwind generates CSS for a class (Tailwind's design system). */
export interface ClassChecker {
  candidatesToCss(classes: string[]): (string | null)[]
}

const MAX_CANDIDATE_LENGTH = 200
// Arbitrary variants are not open to users; only the ones the style compiler emits itself.
const KNOWN_ARBITRARY_VARIANTS = new Set(["[&_a]"])
const PLAIN_VARIANT = /^@?[a-z0-9-]+(\/[a-z0-9-]+)?$/i
const PLAIN_UTILITY = /^[a-z0-9][a-z0-9./-]*$/i
const ARBITRARY_VALUE = /^([a-z0-9-]+)-\[([^[\]]+)\](\/[a-z0-9.]+)?$/i
const VAR_SHORTHAND = /^([a-z0-9-]+)-\((?:[a-z-]+:)?(--[a-z0-9-]+)\)(\/[a-z0-9.]+)?$/i

function splitTopLevel(candidate: string): string[] {
  const parts: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < candidate.length; i++) {
    const ch = candidate[i]
    if (ch === "[" || ch === "(") depth++
    else if (ch === "]" || ch === ")") depth--
    else if (ch === ":" && depth === 0) {
      parts.push(candidate.slice(start, i))
      start = i + 1
    }
  }
  parts.push(candidate.slice(start))
  return parts
}

function checkArbitraryValue(raw: string, options: ValidateOptions): boolean {
  // Optional type hint (`length:`, `color:`); the hint itself is only letters.
  const value = raw.replace(/^[a-z-]+:/i, "")
  const url = /^url\((.*)\)$/.exec(value)
  if (url) return isSafeValue(url[1] ?? "", "url", options)
  return isSafeValue(value.replaceAll("_", " "), "any", options)
}

/** Syntax and safety check of one candidate, without asking Tailwind whether it exists. */
export function isSafeCandidate(candidate: string, options: ValidateOptions = {}): boolean {
  if (!candidate || candidate.length > MAX_CANDIDATE_LENGTH) return false
  const parts = splitTopLevel(candidate)
  const utility = (parts.pop() ?? "").replace(/^!|!$/g, "").replace(/^-/, "")
  for (const variant of parts) {
    if (!PLAIN_VARIANT.test(variant) && !KNOWN_ARBITRARY_VARIANTS.has(variant)) return false
  }
  if (PLAIN_UTILITY.test(utility)) return true
  if (utility.startsWith("[") && utility.endsWith("]")) {
    const inner = utility.slice(1, -1)
    const colon = inner.indexOf(":")
    if (colon < 1 || !ALLOWED_PROPERTIES.has(inner.slice(0, colon))) return false
    return checkArbitraryValue(inner.slice(colon + 1), options)
  }
  const arbitrary = ARBITRARY_VALUE.exec(utility)
  if (arbitrary) return checkArbitraryValue(arbitrary[2] ?? "", options)
  const shorthand = VAR_SHORTHAND.exec(utility)
  return shorthand ? ALLOWED_VAR.test(shorthand[2] ?? "") : false
}

export interface ClassNameResult {
  valid: string[]
  invalid: string[]
}

/** Splits user input into Tailwind classes that generate CSS (`valid`) and the rest (`invalid`). */
export function validateClassName(
  input: string,
  checker: ClassChecker,
  options: ValidateOptions = {},
): ClassNameResult {
  const candidates = [...new Set(input.split(/\s+/).filter(Boolean))]
  const safe = candidates.filter((c) => isSafeCandidate(c, options))
  const css = checker.candidatesToCss(safe)
  const valid = safe.filter((_, i) => Boolean(css[i]))
  return { valid, invalid: candidates.filter((c) => !valid.includes(c)) }
}
