// CSS variable assignment (docs/08 §5): the single allowed `style=` attribute. Data-bound values
// (background image, focal point, dim ratio) are assigned as --wa-* variables; the CSS that reads
// them is still a Tailwind class (`bg-(image:--wa-bg)`).
import { type FreeKind, isSafeValue, type ValidateOptions } from "./validate"

const VAR_NAME = /^--wa-[a-z][a-z0-9-]{0,40}$/

/** One variable: [kind, value]. URL values are given as the bare media path. */
export type StyleVars = Record<string, readonly [FreeKind, string]>

/** Builds a style attribute value; names outside --wa-* and unsafe values are dropped. */
export function toStyleAttribute(vars: StyleVars, options: ValidateOptions = {}): string {
  const out: string[] = []
  for (const [name, [kind, value]] of Object.entries(vars)) {
    if (!VAR_NAME.test(name) || !isSafeValue(value, kind, options)) continue
    out.push(`${name}:${kind === "url" ? `url(${value})` : value}`)
  }
  return out.join(";")
}
