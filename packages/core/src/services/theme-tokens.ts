// Runtime design tokens (docs/12 §5, docs/08 §2.2): a small, validated override set stored in
// `site:theme_tokens` and emitted as CSS variables on public pages. Only values that cannot
// break out of the `<style>` element or inject declarations are accepted.
import { z } from "zod"
import { msg } from "../msg.ts"

const COLOR =
  /^(?:#[0-9a-fA-F]{3,8}|(?:rgb|rgba|hsl|hsla|oklch|oklab|lab|lch|color)\([^<>;&]*\)|[a-zA-Z]{3,30})$/
const FONT = /^[A-Za-z0-9 ,"'-]{1,120}$/
const LENGTH = /^\d+(?:\.\d+)?(?:px|rem|em)$/
const SAFE_URL = /^(?:\/(?!\/)|https?:\/\/)[^\s"'<>{};\\]+$/i
const SAFE_GRADIENT = /^(?:linear|radial)-gradient\([a-zA-Z0-9#%.,()\s_-]+\)$/

const color = (label: string) =>
  z
    .string()
    .trim()
    .max(100)
    .refine((value) => COLOR.test(value), msg(`Enter a valid ${label} color.`))
const font = z
  .string()
  .trim()
  .max(120)
  .refine((value) => FONT.test(value), msg("Enter a font family list."))

export const THEME_COLOR_KEYS = [
  "surface",
  "contrast",
  "primary",
  "background",
  "foreground",
  "card",
  "muted",
  "border",
  "accent1",
  "accent2",
  "accent3",
  "accent4",
  "accent5",
  "accent6",
] as const

export const themeTokensSchema = z
  .object({
    surface: color("surface"),
    contrast: color("contrast"),
    primary: color("primary"),
    background: color("background"),
    foreground: color("foreground"),
    card: color("card"),
    muted: color("muted"),
    border: color("border"),
    accent1: color("accent"),
    accent2: color("accent"),
    accent3: color("accent"),
    accent4: color("accent"),
    accent5: color("accent"),
    accent6: color("accent"),
    fontHeading: font,
    fontBody: font,
    radius: z
      .string()
      .trim()
      .max(20)
      .refine((value) => LENGTH.test(value), msg("Use a pixel or rem length.")),
    contentWidth: z
      .string()
      .trim()
      .max(20)
      .refine((value) => LENGTH.test(value), msg("Use a pixel or rem length.")),
    wideWidth: z
      .string()
      .trim()
      .max(20)
      .refine((value) => LENGTH.test(value), msg("Use a pixel or rem length.")),
    blockSpacing: z
      .string()
      .trim()
      .max(20)
      .refine((value) => LENGTH.test(value), msg("Use a pixel or rem length.")),
    backgroundImage: z
      .string()
      .trim()
      .max(2000)
      .refine((value) => SAFE_URL.test(value), msg("Enter a site path or an http(s) image URL.")),
    backgroundGradient: z
      .string()
      .trim()
      .max(500)
      .refine(
        (value) => SAFE_GRADIENT.test(value),
        msg("Enter a CSS linear-gradient() or radial-gradient()."),
      ),
  })
  .partial()
  .strict()

export type ThemeTokens = z.infer<typeof themeTokensSchema>

/** Block types that can carry site-wide styles from Appearance → Styles → Blocks. */
export const BLOCK_STYLE_TYPES = [
  "core/paragraph",
  "core/image",
  "core/heading",
  "core/gallery",
  "core/list",
  "core/list-item",
  "core/quote",
  "core/accordion",
  "core/accordion-item",
  "core/accordion-heading",
  "core/accordion-panel",
  "core/archives",
  "core/audio",
  "core/button",
  "core/buttons",
  "core/calendar",
  "core/columns",
  "core/cover",
  "core/navigation",
  "core/query",
] as const

/** Typography elements that carry site-wide styles from Appearance → Styles → Typography. */
export const ELEMENT_STYLE_TYPES = [
  "element/text",
  "element/links",
  "element/headings",
  "element/captions",
  "element/buttons",
] as const

export const STYLE_TARGET_TYPES = [...BLOCK_STYLE_TYPES, ...ELEMENT_STYLE_TYPES] as const

const ELEMENT_SELECTORS: Record<(typeof ELEMENT_STYLE_TYPES)[number], string> = {
  "element/text": "body",
  "element/links": "a",
  "element/headings": "h1,h2,h3,h4,h5,h6",
  "element/captions": "figcaption",
  "element/buttons": 'button,[role="button"]',
}

export const BLOCK_FONT_SIZES = ["S", "M", "L", "XL", "XXL"] as const
const FONT_SIZE_VALUES: Record<(typeof BLOCK_FONT_SIZES)[number], string> = {
  S: "0.875rem",
  M: "1rem",
  L: "1.25rem",
  XL: "1.5rem",
  XXL: "2rem",
}

export const blockStyleSchema = z
  .object({
    color: color("text"),
    font: z.enum(["default", "serif", "mono"]),
    fontSize: z.enum(BLOCK_FONT_SIZES),
    appearance: z.enum(["default", "italic", "oblique"]),
    lineHeight: z
      .string()
      .trim()
      .max(10)
      .refine((value) => /^\d+(?:\.\d+)?$/.test(value), msg("Use a unitless line height.")),
    letterSpacing: z
      .string()
      .trim()
      .max(20)
      .refine(
        (value) => /^-?\d+(?:\.\d+)?(?:px|em)$/.test(value),
        msg("Use a pixel or em letter spacing."),
      ),
  })
  .partial()
  .strict()

export const blockStylesSchema = z.partialRecord(z.enum(STYLE_TARGET_TYPES), blockStyleSchema)

export type BlockStyles = z.infer<typeof blockStylesSchema>

/** Public CSS for stored block-level styles; empty when nothing valid is stored. */
export function blockStylesCss(value: unknown): string {
  if (!value || typeof value !== "object" || Array.isArray(value)) return ""
  const parsed = blockStylesSchema.safeParse(value)
  if (!parsed.success) return ""
  const rules: string[] = []
  for (const [type, style] of Object.entries(parsed.data)) {
    const declarations: string[] = []
    if (style.color) declarations.push(`color:${style.color};`)
    if (style.font === "serif") declarations.push("font-family:Georgia,serif;")
    if (style.font === "mono")
      declarations.push("font-family:ui-monospace,SFMono-Regular,Menlo,monospace;")
    if (style.fontSize) declarations.push(`font-size:${FONT_SIZE_VALUES[style.fontSize]};`)
    if (style.appearance && style.appearance !== "default")
      declarations.push(`font-style:${style.appearance};`)
    if (style.lineHeight) declarations.push(`line-height:${style.lineHeight};`)
    if (style.letterSpacing) declarations.push(`letter-spacing:${style.letterSpacing};`)
    if (declarations.length) {
      const selector =
        ELEMENT_SELECTORS[type as (typeof ELEMENT_STYLE_TYPES)[number]] ??
        `[data-wa-type="${type}"]`
      rules.push(`${selector}{${declarations.join("")}}`)
    }
  }
  return rules.join("")
}

const CSS_NAMES: Record<string, string[]> = {
  surface: ["--color-surface"],
  contrast: ["--color-contrast"],
  primary: ["--primary"],
  background: ["--background"],
  foreground: ["--foreground"],
  card: ["--card"],
  muted: ["--muted"],
  border: ["--border"],
  accent1: ["--color-accent-1"],
  accent2: ["--color-accent-2"],
  accent3: ["--color-accent-3"],
  accent4: ["--color-accent-4"],
  accent5: ["--color-accent-5"],
  accent6: ["--color-accent-6"],
  fontHeading: ["--wa-font-heading", "--font-heading"],
  fontBody: ["--wa-font-body", "--font-sans"],
  radius: ["--radius-wa", "--radius"],
  contentWidth: ["--container-content"],
  wideWidth: ["--container-wide"],
  blockSpacing: ["--wa-block-spacing"],
  backgroundImage: ["--wa-site-background-image"],
  backgroundGradient: ["--wa-site-background-gradient"],
}

/** Validated inline CSS for the public theme; empty when nothing is stored. */
export function themeTokensCss(value: unknown): string {
  if (!value || typeof value !== "object" || Array.isArray(value)) return ""
  const parsed = themeTokensSchema.safeParse(value)
  if (!parsed.success) return ""
  const declarations = Object.entries(parsed.data)
    .filter(([key, token]) => token && CSS_NAMES[key])
    .flatMap(([key, token]) => {
      const value = key === "backgroundImage" ? `url("${token}")` : token
      return (CSS_NAMES[key] ?? []).map((name) => `${name}: ${value};`)
    })
  return declarations.length ? `html:root{${declarations.join("")}}` : ""
}

/** Ready-made style variations for Appearance → Styles → Browse styles. */
export const THEME_VARIATIONS: readonly { id: string; tokens: ThemeTokens }[] = [
  { id: "default", tokens: {} },
  {
    id: "warm",
    tokens: {
      background: "#faf7f0",
      foreground: "#1f2937",
      primary: "#b45309",
      card: "#fffdf8",
      muted: "#f3ece2",
      border: "#d6c8b8",
    },
  },
  {
    id: "cool",
    tokens: {
      background: "#f4f7fb",
      foreground: "#12212b",
      primary: "#0e7490",
      card: "#ffffff",
      muted: "#e8eff6",
      border: "#c3d1de",
    },
  },
  {
    id: "forest",
    tokens: {
      background: "#f5f7f2",
      foreground: "#1f2a1f",
      primary: "#2f6f3e",
      card: "#ffffff",
      muted: "#e9efe4",
      border: "#c4d0bd",
    },
  },
  {
    id: "midnight",
    tokens: {
      background: "#111827",
      foreground: "#f9fafb",
      primary: "#a78bfa",
      card: "#1f2937",
      muted: "#1f2937",
      border: "#374151",
    },
  },
  {
    id: "sand",
    tokens: {
      background: "#f6f1e7",
      foreground: "#2b2118",
      primary: "#8a5a2b",
      card: "#fffaf2",
      muted: "#ede3d2",
      border: "#d5c3a8",
    },
  },
  {
    id: "berry",
    tokens: {
      background: "#fbf4f7",
      foreground: "#2a1620",
      primary: "#9d174d",
      card: "#fffafc",
      muted: "#f4e4eb",
      border: "#dfc0ce",
    },
  },
  {
    id: "slate",
    tokens: {
      background: "#f3f4f6",
      foreground: "#111827",
      primary: "#334155",
      card: "#ffffff",
      muted: "#e5e7eb",
      border: "#cbd5e1",
    },
  },
]
