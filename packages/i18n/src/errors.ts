// Display-time translation of service and validation errors. Core keeps English message ids
// (marked with its own `msg()` so `locale:extract` finds them); zod's built-in messages carry
// values, so the common issue codes are matched here and mapped to translated templates.
import { msg } from "./msg.ts"

type Translate = (message: string, values?: Record<string, unknown>) => string
type Rule = [RegExp, (match: RegExpMatchArray, t: Translate) => string]

const required = (_: RegExpMatchArray, t: Translate) => t("This field is required.")
const choose = (_: RegExpMatchArray, t: Translate) => t("Choose a valid option.")

// Zod 4 English messages (zod/v4/locales/en): invalid_type, too_small, too_big, invalid_value,
// invalid_format email/url, plus core's `notFound()` text.
const RULES: Rule[] = [
  [/^Invalid input: expected \w+, received undefined$/, required],
  [/^Invalid input: expected \w+, received \w+$/, (_, t) => t("Enter a valid value.")],
  [/^Too small: expected string to have >=?1 characters$/, required],
  [
    /^Too small: expected string to have (?:>=|exactly )(\d+) characters$/,
    ([, count], t) => t("Use at least {count} characters.", { count }),
  ],
  [
    /^Too big: expected string to have (?:<=|exactly )(\d+) characters$/,
    ([, count], t) => t("Use at most {count} characters.", { count }),
  ],
  [
    /^Too small: expected (?:array|set) to have (?:>=|exactly )(\d+) items$/,
    ([, count], t) => t("Choose at least {count} items.", { count }),
  ],
  [
    /^Too big: expected (?:array|set) to have (?:<=|exactly )(\d+) items$/,
    ([, count], t) => t("Choose at most {count} items.", { count }),
  ],
  [
    /^Too small: expected \w+ to be (?:>=|>|exactly )(-?[\d.]+)$/,
    ([, min], t) => t("Enter a value of at least {min}.", { min }),
  ],
  [
    /^Too big: expected \w+ to be (?:<=|<|exactly )(-?[\d.]+)$/,
    ([, max], t) => t("Enter a value of at most {max}.", { max }),
  ],
  [/^Invalid option: expected one of /, choose],
  [/^Invalid input: expected /, choose],
  [/^Invalid email address$/, (_, t) => t("Enter a valid email address.")],
  [/^Invalid URL$/, (_, t) => t("Enter a valid URL.")],
  [/^Invalid string: must match pattern /, (_, t) => t("Enter a valid value.")],
  [/^Invalid input$/, (_, t) => t("Enter a valid value.")],
  [/^(.+) not found$/, ([, name = ""], t) => t("{name} not found", { name: t(name) })],
]

/** Names core passes to `notFound()`. */
export const NOT_FOUND_NAMES = [
  msg("Collection"),
  msg("Comment"),
  msg("Entry"),
  msg("Job"),
  msg("Media"),
  msg("Menu"),
  msg("Menu item"),
  msg("Taxonomy"),
  msg("Term"),
  msg("User"),
]

/** The translated template for a zod built-in or `notFound()` message, or undefined. */
export function translateBuiltIn(message: string, t: Translate): string | undefined {
  for (const [pattern, render] of RULES) {
    const match = message.match(pattern)
    if (match) return render(match, t)
  }
  return undefined
}
