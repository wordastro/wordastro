// The single Markdown configuration for DB entries and Astro content (docs/05 §6, docs/21 §9).
// `astro.config.mjs` imports this object and the runtime renderer calls its processor, so there
// is one pipeline and no copied options.
import { unified } from "@astrojs/markdown-remark"
import rehypeAutolinkHeadings from "rehype-autolink-headings"
import rehypeExternalLinks from "rehype-external-links"
import rehypeSlug from "rehype-slug"
import remarkDirective from "remark-directive"
import { createHighlighterCore, type HighlighterCore, type ThemeRegistration } from "shiki/core"
import { createJavaScriptRegexEngine } from "shiki/engine/javascript"
import bash from "shiki/langs/bash.mjs"
import css from "shiki/langs/css.mjs"
import html from "shiki/langs/html.mjs"
import javascript from "shiki/langs/javascript.mjs"
import json from "shiki/langs/json.mjs"
import typescript from "shiki/langs/typescript.mjs"
import { stripRawHtml, waDirectives } from "./markdown-plugins"

// Two themes built from the design tokens (packages/ui-preset/src/theme.css). Shiki's theme
// registry is small: two names, a handful of scopes, and the editor colours.
const LIGHT = "wa-light"
const DARK = "wa-dark"

const tokenColors = (value: {
  comment: string
  keyword: string
  string: string
  number: string
  name: string
  type: string
}) => [
  {
    scope: ["comment", "punctuation.definition.comment"],
    settings: { foreground: value.comment, fontStyle: "italic" },
  },
  { scope: ["keyword", "storage", "keyword.control"], settings: { foreground: value.keyword } },
  { scope: ["string", "constant.other.symbol"], settings: { foreground: value.string } },
  {
    scope: ["constant.numeric", "constant.language", "support.constant"],
    settings: { foreground: value.number },
  },
  {
    scope: ["entity.name.function", "support.function", "variable.function"],
    settings: { foreground: value.name },
  },
  {
    scope: ["entity.name.type", "support.type", "support.class"],
    settings: { foreground: value.type },
  },
  {
    scope: ["entity.name.tag", "entity.other.attribute-name"],
    settings: { foreground: value.keyword },
  },
]

export const shikiThemes: Record<"light" | "dark", ThemeRegistration> = {
  light: {
    name: LIGHT,
    type: "light",
    colors: { "editor.background": "#ffffff", "editor.foreground": "#3c434a" },
    tokenColors: tokenColors({
      comment: "#646970",
      keyword: "#3858e9",
      string: "#183ad6",
      number: "#d63638",
      name: "#1d2327",
      type: "#2c3338",
    }),
  },
  dark: {
    name: DARK,
    type: "dark",
    colors: { "editor.background": "#1e1e1e", "editor.foreground": "#f0f0f0" },
    tokenColors: tokenColors({
      comment: "#bcbcbc",
      keyword: "#8ea6ff",
      string: "#b7c7ff",
      number: "#ff8a8a",
      name: "#ffffff",
      type: "#f0f0f0",
    }),
  },
}

// Short language list and the JavaScript regex engine keep Shiki out of the Workers size budget;
// unknown fences stay as plain code. Add a language here when content needs it.
const languages = [bash, css, html, javascript, json, typescript]
const languageNames = new Set([
  "bash",
  "css",
  "html",
  "js",
  "javascript",
  "json",
  "ts",
  "typescript",
])

let highlighter: Promise<HighlighterCore> | undefined
const getHighlighter = () =>
  (highlighter ??= createHighlighterCore({
    themes: Object.values(shikiThemes),
    langs: languages,
    engine: createJavaScriptRegexEngine(),
  }))

interface HastNode {
  type: string
  tagName?: string
  value?: string
  properties?: Record<string, unknown>
  children?: HastNode[]
}

const textOf = (node: HastNode): string =>
  node.type === "text" ? (node.value ?? "") : (node.children ?? []).map(textOf).join("")

const languageOf = (node: HastNode): string | undefined => {
  const value = node.properties?.className
  const names = Array.isArray(value) ? value : typeof value === "string" ? [value] : []
  for (const name of names) {
    if (typeof name !== "string") continue
    const match = /^language-(.+)$/.exec(name)
    if (match?.[1]) return match[1]
  }
  return undefined
}

/** Shiki highlighting with the two theme-token themes; runs after remark-rehype. */
export function rehypeWaShiki() {
  return async (tree: HastNode): Promise<void> => {
    const shiki = await getHighlighter()
    const highlight = async (parent: HastNode): Promise<void> => {
      const children = parent.children
      if (!children) return
      for (let index = 0; index < children.length; index += 1) {
        const node = children[index]
        if (!node) continue
        if (node.type === "element" && node.tagName === "pre") {
          const code = node.children?.find((child) => child.tagName === "code")
          const lang = code ? languageOf(code) : undefined
          if (!code || !lang || !languageNames.has(lang)) continue
          try {
            const result = shiki.codeToHast(textOf(code).replace(/\n$/, ""), {
              lang,
              themes: { light: LIGHT, dark: DARK },
              defaultColor: "light",
            })
            const replacement = result.children[0] as HastNode | undefined
            if (!replacement) continue
            replacement.properties = {
              ...replacement.properties,
              className: `${String(replacement.properties?.className ?? "")} astro-code`.trim(),
            }
            children[index] = replacement
          } catch (error) {
            console.error(`Skipping Shiki highlight for ${lang}`, error)
          }
          continue
        }
        await highlight(node)
      }
    }
    await highlight(tree)
  }
}

export const markdownConfig = {
  // Shiki is provided by `rehypeWaShiki` above with the JS engine; Astro's built-in highlighter
  // would pull the Oniguruma wasm into the Workers bundle.
  syntaxHighlight: false as const,
  shikiConfig: { themes: shikiThemes, defaultColor: "light" as const },
  processor: unified({
    remarkPlugins: [remarkDirective, stripRawHtml, waDirectives],
    rehypePlugins: [
      rehypeSlug,
      [rehypeAutolinkHeadings, { behavior: "append" }],
      [rehypeExternalLinks, { target: "_blank", rel: ["noopener", "noreferrer"] }],
      rehypeWaShiki,
    ],
  }),
}
