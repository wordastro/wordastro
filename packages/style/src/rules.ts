// Rule table (docs/08 §3): each style path binds a control to a Tailwind prefix, its token set and
// the free-value kind accepted when the value is not a token.
import type { FreeKind } from "./validate"

export interface StyleRule {
  /** Tailwind prefix; "" means the token itself is the class (`flex`, `sticky`). */
  prefix: string
  tokens: readonly string[]
  /** Free-value kind; omitted means token only. */
  free?: FreeKind
  /** Prefix for free values when it differs from the token prefix (`bg-size-[…]`). */
  freePrefix?: string
  /** Type hint for free values that Tailwind cannot infer (`text-[length:clamp(…)]`). */
  hint?: string
  /** Token that maps to the bare prefix (`border` for width "1"). */
  bare?: string
  /** Negative tokens allowed (`-mt-4`). */
  negative?: boolean
}

export const COLOR_TOKENS = [
  ...["surface", "contrast", "accent-1", "accent-2", "accent-3"],
  ...["accent-4", "accent-5", "accent-6"],
] as const
export const SPACING_TOKENS = [
  ...["0", "px", "0.5", "1", "1.5", "2", "2.5", "3", "4", "5", "6", "8", "10", "12", "16", "20"],
  ...["24", "32", "40", "48", "64"],
]
export const FONT_SIZE_TOKENS = [
  ...["xs", "sm", "base", "lg", "xl", "2xl", "3xl", "4xl", "5xl", "6xl", "7xl", "8xl", "9xl"],
]
const RADIUS_TOKENS = ["none", "xs", "sm", "md", "lg", "xl", "2xl", "3xl", "full", "wa"]
const SIZE_TOKENS = [
  "auto",
  "full",
  "fit",
  "min",
  "max",
  "screen",
  "1/2",
  "1/3",
  "2/3",
  "1/4",
  "3/4",
]
const OPACITY_TOKENS = Array.from({ length: 21 }, (_, i) => String(i * 5))

const color = (prefix: string): StyleRule => ({
  prefix,
  tokens: COLOR_TOKENS,
  free: "color",
  hint: "color",
})
const spacing = (prefix: string): StyleRule => ({ prefix, tokens: SPACING_TOKENS, free: "length" })
const margin = (prefix: string): StyleRule => ({
  prefix,
  tokens: [...SPACING_TOKENS, "auto"],
  free: "length",
  negative: true,
})
const radius = (prefix: string): StyleRule => ({ prefix, tokens: RADIUS_TOKENS, free: "length" })
const borderWidth = (prefix: string): StyleRule => ({
  prefix,
  tokens: ["0", "2", "4", "8"],
  free: "length",
  hint: "length",
  bare: "1",
})

// Sides use logical utilities (ps/pe, ms/me, rounded-ss, border-s) so layouts mirror in RTL.
export const RULES: Record<string, StyleRule> = {
  "color.text": color("text"),
  "color.background": color("bg"),
  "color.gradient": { prefix: "bg", tokens: [], free: "gradient", hint: "image" },
  "color.link": color("[&_a]:text"),
  "typography.fontSize": {
    prefix: "text",
    tokens: FONT_SIZE_TOKENS,
    free: "length",
    hint: "length",
  },
  "typography.lineHeight": {
    prefix: "leading",
    tokens: ["none", "tight", "snug", "normal", "relaxed", "loose"],
    free: "length",
  },
  "typography.letterSpacing": {
    prefix: "tracking",
    tokens: ["tighter", "tight", "normal", "wide", "wider", "widest"],
    free: "length",
  },
  "typography.fontWeight": {
    prefix: "font",
    tokens: [
      "thin",
      "extralight",
      "light",
      "normal",
      "medium",
      "semibold",
      "bold",
      "extrabold",
      "black",
    ],
    free: "weight",
  },
  "typography.fontFamily": { prefix: "font", tokens: ["heading", "body", "mono"] },
  "spacing.padding.all": spacing("p"),
  "spacing.padding.x": spacing("px"),
  "spacing.padding.y": spacing("py"),
  "spacing.padding.top": spacing("pt"),
  "spacing.padding.bottom": spacing("pb"),
  "spacing.padding.left": spacing("ps"),
  "spacing.padding.right": spacing("pe"),
  "spacing.margin.all": margin("m"),
  "spacing.margin.x": margin("mx"),
  "spacing.margin.y": margin("my"),
  "spacing.margin.top": margin("mt"),
  "spacing.margin.bottom": margin("mb"),
  "spacing.margin.left": margin("ms"),
  "spacing.margin.right": margin("me"),
  "spacing.blockGap": spacing("gap"),
  "dimensions.minHeight": {
    prefix: "min-h",
    tokens: ["screen", "full", "svh", "dvh"],
    free: "length",
  },
  "dimensions.width": { prefix: "w", tokens: SIZE_TOKENS, free: "length" },
  "dimensions.height": { prefix: "h", tokens: SIZE_TOKENS, free: "length" },
  "dimensions.aspectRatio": {
    prefix: "aspect",
    tokens: ["auto", "square", "video", "4/3", "3/2", "21/9"],
    free: "ratio",
  },
  "border.width.all": borderWidth("border"),
  "border.width.top": borderWidth("border-t"),
  "border.width.bottom": borderWidth("border-b"),
  "border.width.left": borderWidth("border-s"),
  "border.width.right": borderWidth("border-e"),
  "border.color": color("border"),
  "border.style": { prefix: "border", tokens: ["solid", "dashed", "dotted", "double", "none"] },
  "border.radius.all": radius("rounded"),
  "border.radius.topLeft": radius("rounded-ss"),
  "border.radius.topRight": radius("rounded-se"),
  "border.radius.bottomRight": radius("rounded-ee"),
  "border.radius.bottomLeft": radius("rounded-es"),
  shadow: {
    prefix: "shadow",
    tokens: ["2xs", "xs", "sm", "md", "lg", "xl", "2xl", "none"],
    free: "shadow",
  },
  "layout.display": {
    prefix: "",
    tokens: [
      "block",
      "inline-block",
      "flex",
      "inline-flex",
      "grid",
      "inline-grid",
      "hidden",
      "contents",
    ],
  },
  "layout.direction": { prefix: "flex", tokens: ["row", "row-reverse", "col", "col-reverse"] },
  "layout.wrap": { prefix: "flex", tokens: ["wrap", "nowrap", "wrap-reverse"] },
  "layout.justify": {
    prefix: "justify",
    tokens: ["start", "end", "center", "between", "around", "evenly", "stretch"],
  },
  "layout.align": { prefix: "items", tokens: ["start", "end", "center", "baseline", "stretch"] },
  "layout.columns": {
    prefix: "grid-cols",
    tokens: ["none", "subgrid", ...Array.from({ length: 12 }, (_, i) => String(i + 1))],
    free: "length",
  },
  "layout.maxWidth": {
    prefix: "max-w",
    tokens: ["none", "full", "content", "wide", "prose", "sm", "md", "lg", "xl", "2xl", "3xl"],
    free: "length",
  },
  "position.type": { prefix: "", tokens: ["static", "relative", "absolute", "fixed", "sticky"] },
  "position.top": { prefix: "top", tokens: [...SPACING_TOKENS, "auto", "full"], free: "length" },
  "position.zIndex": {
    prefix: "z",
    tokens: ["auto", "0", "10", "20", "30", "40", "50"],
    free: "int",
  },
  "filter.opacity": { prefix: "opacity", tokens: OPACITY_TOKENS, free: "percent" },
  "background.size": {
    prefix: "bg",
    tokens: ["auto", "cover", "contain"],
    free: "position",
    freePrefix: "bg-size",
  },
  "background.position": {
    prefix: "bg",
    tokens: [
      "center",
      "top",
      "bottom",
      "left",
      "right",
      "top-left",
      "top-right",
      "bottom-left",
      "bottom-right",
    ],
    free: "position",
    freePrefix: "bg-position",
  },
  "background.repeat": {
    prefix: "bg",
    tokens: ["repeat", "no-repeat", "repeat-x", "repeat-y", "repeat-round", "repeat-space"],
  },
  "background.image": { prefix: "bg", tokens: [], free: "url" },
}
