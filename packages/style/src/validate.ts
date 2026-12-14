// Free-value validator (docs/08 §6). User and AI input ends up in CSS, so every value is checked
// against a character allow-list and a token grammar: only known units, functions, identifiers and
// theme variables pass. The same module runs in the browser and on the server.

export type FreeKind =
  | "length"
  | "color"
  | "gradient"
  | "shadow"
  | "position"
  | "ratio"
  | "url"
  | "weight"
  | "int"
  | "percent"
  | "any"

export interface ValidateOptions {
  /** Extra origins allowed for media URLs (configured CDN), e.g. "https://cdn.example.com". */
  mediaOrigins?: readonly string[]
}

export const MAX_VALUE_LENGTH = 120
const MAX_DEPTH = 4

// Theme variables a value may read through var(). Element variables (§5) use the --wa- prefix.
export const ALLOWED_VAR =
  /^--(color-(surface|contrast|accent-[1-6])|font-(heading|body|mono)|radius-wa|container-(content|wide)|spacing|wa-[a-z][a-z0-9-]{0,40})$/

const set = (...items: string[]) => new Set(items)
const LENGTH_UNITS = set(
  ...["px", "rem", "em", "%", "vw", "vh", "svh", "dvh", "lvh", "ch", "ex"],
  ...["vmin", "vmax", "cqw", "cqh", "fr"],
)
const ANGLE_UNITS = set("deg", "turn", "rad", "grad")
const MATH = ["calc", "clamp", "min", "max", "var"]
const COLOR_FUNCS = ["rgb", "rgba", "hsl", "hsla", "hwb", "lab", "lch", "oklch", "oklab"]
const COLOR_FUNCS_ALL = [...COLOR_FUNCS, "color-mix", "color", "var"]
const GRADIENT_FUNCS = ["linear-gradient", "radial-gradient", "conic-gradient"]
const GRADIENT_FUNCS_ALL = [...GRADIENT_FUNCS, ...GRADIENT_FUNCS.map((f) => `repeating-${f}`)]
const COLOR_IDENTS = [
  ...["transparent", "currentcolor", "none", "in", "srgb", "srgb-linear", "display-p3"],
  ...[
    "oklch",
    "oklab",
    "hsl",
    "hwb",
    "lab",
    "lch",
    "shorter",
    "longer",
    "increasing",
    "decreasing",
  ],
  "hue",
]
const SIDES = ["top", "bottom", "left", "right", "center"]

interface KindRule {
  funcs: Set<string>
  idents: Set<string> | "any"
  units: Set<string>
  hex: boolean
}

const RULES: Record<string, KindRule> = {
  length: {
    funcs: set(...MATH, "repeat", "minmax", "fit-content"),
    idents: set("auto", "auto-fill", "auto-fit", "min-content", "max-content"),
    units: LENGTH_UNITS,
    hex: false,
  },
  color: {
    funcs: set(...COLOR_FUNCS_ALL),
    idents: set(...COLOR_IDENTS),
    units: set("%", ...ANGLE_UNITS),
    hex: true,
  },
  gradient: {
    funcs: set(...GRADIENT_FUNCS_ALL, ...COLOR_FUNCS_ALL, ...MATH),
    idents: set(...COLOR_IDENTS, ...SIDES, "to", "at", "circle", "ellipse", "from"),
    units: set(...LENGTH_UNITS, ...ANGLE_UNITS),
    hex: true,
  },
  shadow: {
    funcs: set(...COLOR_FUNCS_ALL, ...MATH),
    idents: set(...COLOR_IDENTS, "inset"),
    units: LENGTH_UNITS,
    hex: true,
  },
  position: {
    funcs: set(...MATH),
    idents: set(...SIDES, "auto", "cover", "contain"),
    units: LENGTH_UNITS,
    hex: false,
  },
  // Arbitrary properties and user classes: any plain identifier, but still only safe functions.
  any: {
    funcs: set(
      ...MATH,
      ...COLOR_FUNCS_ALL,
      ...GRADIENT_FUNCS_ALL,
      "repeat",
      "minmax",
      "fit-content",
    ),
    idents: "any",
    units: set(...LENGTH_UNITS, ...ANGLE_UNITS, "s", "ms"),
    hex: true,
  },
}

const PATTERNS: Partial<Record<FreeKind, RegExp>> = {
  ratio: /^\d{1,4}(\.\d{1,3})?\s*\/\s*\d{1,4}(\.\d{1,3})?$/,
  weight: /^[1-9]00$/,
  int: /^-?\d{1,4}$/,
  percent: /^\d{1,3}(\.\d{1,2})?%$/,
}

// Characters a grammar value may contain. Everything that can end a declaration, open a block,
// start a comment, escape, quote or carry a scheme (`;{}\@<>"'_:!`) is outside this set.
const CHARSET = /^[A-Za-z0-9#%.,()/*+\- ]+$/
const TOKEN =
  /\s*(?:(#[0-9a-f]+)\b|((?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)([a-z]+|%)?|(-?[a-z][a-z0-9-]*)\(|(--[a-z][a-z0-9-]*|-?[a-z][a-z0-9-]*)|([(),/*+-]))/iy

function checkGrammar(value: string, rule: KindRule): boolean {
  TOKEN.lastIndex = 0
  let depth = 0
  let count = 0
  let expectVar = false
  while (TOKEN.lastIndex < value.length) {
    const start = TOKEN.lastIndex
    const m = TOKEN.exec(value)
    if (!m || TOKEN.lastIndex === start) return value.slice(start).trim() === ""
    count++
    const [, hex, num, unit, func, ident, op] = m
    if (expectVar) {
      // var() takes exactly one allowed theme variable, no fallback.
      if (!ident || !ALLOWED_VAR.test(ident)) return false
      const close = /\s*\)/y
      close.lastIndex = TOKEN.lastIndex
      if (!close.test(value)) return false
      TOKEN.lastIndex = close.lastIndex
      depth--
      expectVar = false
    } else if (hex) {
      if (!rule.hex || ![4, 5, 7, 9].includes(hex.length)) return false
    } else if (num !== undefined) {
      if (unit && !rule.units.has(unit.toLowerCase())) return false
    } else if (func) {
      if (!rule.funcs.has(func.toLowerCase())) return false
      if (++depth > MAX_DEPTH) return false
      expectVar = func.toLowerCase() === "var"
    } else if (ident) {
      if (ident.startsWith("--")) return false
      if (rule.idents !== "any" && !rule.idents.has(ident.toLowerCase())) return false
    } else if (op === "(") {
      if (++depth > MAX_DEPTH) return false
    } else if (op === ")") {
      if (--depth < 0) return false
    }
  }
  return count > 0 && depth === 0 && !expectVar
}

const MEDIA_PATH = /^\/_wa\/media\/(?:[A-Za-z0-9._-]+\/)*[A-Za-z0-9._-]+$/

function isMediaUrl(value: string, options: ValidateOptions): boolean {
  if (value.split("/").includes("..")) return false
  if (MEDIA_PATH.test(value)) return true
  return (options.mediaOrigins ?? []).some((origin) => {
    const path = value.startsWith(`${origin}/`) ? value.slice(origin.length) : ""
    return /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(origin) && /^(\/[A-Za-z0-9._-]+)+$/.test(path)
  })
}

/** True when `value` is a safe free CSS value of the given kind. */
export function isSafeValue(value: string, kind: FreeKind, options: ValidateOptions = {}): boolean {
  if (typeof value !== "string" || value.length === 0 || value.length > MAX_VALUE_LENGTH)
    return false
  if (kind === "url") return isMediaUrl(value, options)
  if (!CHARSET.test(value) || value.includes("/*") || value.includes("*/")) return false
  const pattern = PATTERNS[kind]
  if (pattern) return pattern.test(value)
  const rule = RULES[kind]
  return rule ? checkGrammar(value, rule) : false
}
