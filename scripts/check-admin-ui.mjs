#!/usr/bin/env node
// Guards the admin UI contract (docs/01 §1, docs/08): only Bejamas UI / @wa/ui components and
// theme tokens; no raw color, arbitrary color class, style= attribute, <style> block or separate
// .css file (except global.css). Plain Node, no dependencies.
// Usage: node scripts/check-admin-ui.mjs [dir...]  (default: packages/{admin,editor,ui}/src)
import { readdirSync, readFileSync, statSync } from "node:fs"
import { basename, dirname, join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const SOURCE = /\.(ts|js|svelte|astro)$/
const TEST = /\.(test|spec)\./
// In the docs (08 §2.1) global.css is the only exception; the globals.css spelling is also accepted.
const ALLOWED_CSS = new Set(["global.css", "globals.css", "theme.css"])
const DEFAULT_DIRS = ["packages/ui/src", "packages/ui-preset/src", "apps/web/src"]

// Short, explicit list: libraries that duplicate what Bejamas UI (@wa/ui wrappers) already provides.
const BANNED_IMPORTS = [
  ["bits-ui", "use it through @wa/ui"],
  ["@melt-ui/", "use it through @wa/ui"],
  ["shadcn-svelte", "use @wa/ui components"],
  ["flowbite-svelte", "use @wa/ui components"],
  ["flowbite", "use @wa/ui components"],
  ["@skeletonlabs/", "use @wa/ui components"],
  ["daisyui", "use @wa/ui components"],
  ["@smui/", "use @wa/ui components"],
  ["carbon-components-svelte", "use @wa/ui components"],
  ["sveltestrap", "use @wa/ui components"],
  ["@radix-ui/", "use @wa/ui components"],
  ["@headlessui/", "use @wa/ui components"],
  ["@mui/", "use @wa/ui components"],
  ["antd", "use @wa/ui components"],
]

const IMPORT =
  /(?:^|[\s;])(?:import|export)\s[^"']*?from\s*["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)|^\s*import\s*["']([^"']+)["']/gm
const RAW_COLOR_FN = /\b(?:rgb|rgba|hsl|hsla|oklch|oklab|lab|lch|hwb|color)\(/i
const RAW_HEX = /#[0-9a-f]{3,8}\b/gi
// `bg-[#fff]`, `text-[rgb(...)]`, `border-[color:var(--x)]`: an arbitrary value carrying a color.
const ARBITRARY_COLOR =
  /\b[a-z-]+-\[(?:#|(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb|color)\(|color:)[^\]]*\]/gi
const STYLE_BLOCK = /<style\b/i
const STYLE_ATTR = /(?:^|[\s<])style\s*=\s*["'{]/
// Physical left/right utilities break right-to-left layouts; use the logical ones (ms/me, ps/pe,
// start/end, text-start/end, border-s/e, rounded-s/e). A line ending in this comment is allowed.
const PHYSICAL =
  /(?<=^|[\s"'`{:!])-?(?:(?:m|p|scroll-m|scroll-p)[lr]-[\w./[\]-]+|(?:left|right)-[\w./[\]-]+|(?:text|float|clear)-(?:left|right)|(?:border|rounded)-(?:[lr]|[tb][lr])(?:-[\w./[\]-]+)?)(?=!?(?:$|[\s"'`}]))/g
const PHYSICAL_ALLOW = "admin-ui-allow-physical"

/** `@melt-ui/` matches the scope; `flowbite` also matches `flowbite/x` but not `flowbite-svelte`. */
function matchesPackage(spec, entry) {
  const name = entry.replace(/\/$/, "")
  return spec === name || spec.startsWith(`${name}/`)
}

function importSpecs(line) {
  const specs = []
  for (const match of line.matchAll(IMPORT)) specs.push(match[1] ?? match[2] ?? match[3])
  return specs
}

/** `#...` inside `href="#feed"`, `to="#add"` or `/docs#add` is a URL fragment, not a color. */
function isUrlFragment(line, index) {
  const before = line.slice(0, index)
  return /(?:href|to)\s*=\s*["'][^"']*$/.test(before) || before.endsWith("/")
}

/** Scans one file's text; returns a `{ line, reason }` list (empty means clean). */
export function scanText(text) {
  const hits = []
  text.split(/\r?\n/).forEach((line, index) => {
    const lineNo = index + 1
    for (const spec of importSpecs(line)) {
      const banned = BANNED_IMPORTS.find(([entry]) => matchesPackage(spec, entry))
      if (banned)
        hits.push({ line: lineNo, reason: `forbidden UI import "${spec}" (${banned[1]})` })
    }
    const arbitrary = [...line.matchAll(ARBITRARY_COLOR)]
    for (const match of arbitrary) {
      hits.push({ line: lineNo, reason: `arbitrary color class "${match[0]}"` })
    }
    // A hex/rgb value inside an arbitrary color class is not reported twice.
    const inside = (index) =>
      arbitrary.some((m) => index >= m.index && index < m.index + m[0].length)
    const color = line.match(RAW_COLOR_FN)
    if (color && !inside(color.index))
      hits.push({ line: lineNo, reason: `raw color value "${color[0]}"` })
    for (const match of line.matchAll(RAW_HEX)) {
      if (!isUrlFragment(line, match.index) && !inside(match.index)) {
        hits.push({ line: lineNo, reason: `raw color value "${match[0]}"` })
      }
    }
    if (STYLE_BLOCK.test(line)) hits.push({ line: lineNo, reason: "<style> block" })
    if (STYLE_ATTR.test(line)) hits.push({ line: lineNo, reason: "style= attribute" })
    if (!line.includes(PHYSICAL_ALLOW)) {
      for (const match of line.matchAll(PHYSICAL)) {
        hits.push({
          line: lineNo,
          reason: `physical direction class "${match[0]}" (use start/end)`,
        })
      }
    }
  })
  return hits
}

/** Strips comments while keeping line breaks, so reported line numbers stay correct. */
function stripCssComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, " "))
}

/**
 * Authored CSS declarations must be a custom property or an `@apply`; raw properties fail.
 * At-rules are directives and pass except `@utility`.
 */
export function scanCss(text) {
  const hits = []
  const clean = stripCssComments(text)
  const lineAt = (index) => clean.slice(0, index).split("\n").length
  for (const match of clean.matchAll(/@utility\b/g)) {
    hits.push({ line: lineAt(match.index), reason: "@utility is not allowed" })
  }
  // A declaration is a property followed by `:` and whitespace, after `{`, `;` or the start.
  // The whitespace requirement keeps pseudo-selectors like `a:hover` from matching.
  for (const match of clean.matchAll(/(?:^|[;{])\s*(-{0,2}[A-Za-z][\w-]*)\s*:\s+([^;{}]*)/g)) {
    const property = match[1]
    if (property.startsWith("--")) continue
    const value = match[2].trim()
    const propertyIndex = match.index + match[0].indexOf(property)
    hits.push({
      line: lineAt(propertyIndex),
      reason: `raw CSS declaration "${property}: ${value}"`,
    })
  }
  return hits
}

/** Generated theme CSS is kept as-is (tokens + component rules), so it is not hand-authored. */
function isGeneratedCss(text) {
  return text.trimStart().startsWith("/* GENERATED")
}

function walk(dir, out = { sources: [], css: [] }) {
  let entries
  try {
    entries = readdirSync(dir)
  } catch {
    return out
  }
  for (const name of entries) {
    if (name === "node_modules" || name === "dist" || name === "build") continue
    const path = join(dir, name)
    if (statSync(path).isDirectory()) walk(path, out)
    else if (name.endsWith(".css")) out.css.push(path)
    else if (SOURCE.test(name) && !TEST.test(name)) out.sources.push(path)
  }
  return out
}

/** Scans all given directories; returns `{ hits: [{ file, line, reason }], fileCount }`. */
export function checkDirs(dirs, root = process.cwd()) {
  const hits = []
  let fileCount = 0
  for (const dir of dirs) {
    const { sources, css } = walk(resolve(root, dir))
    fileCount += sources.length + css.length
    for (const file of css) {
      if (!ALLOWED_CSS.has(basename(file))) {
        hits.push({
          file,
          line: 1,
          reason: "separate .css file (only global.css; style through Tailwind classes)",
        })
      }
      const text = readFileSync(file, "utf8")
      if (isGeneratedCss(text)) continue
      for (const hit of scanCss(text)) hits.push({ file, ...hit })
    }
    for (const file of sources) {
      for (const hit of scanText(readFileSync(file, "utf8"))) hits.push({ file, ...hit })
    }
  }
  return { hits, fileCount }
}

function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
  const dirs = process.argv.length > 2 ? process.argv.slice(2) : DEFAULT_DIRS
  const { hits, fileCount } = checkDirs(dirs, root)
  for (const hit of hits) console.error(`${relative(root, hit.file)}:${hit.line}: ${hit.reason}`)
  if (hits.length) process.exit(1)
  console.log(`check:admin-ui ok (${fileCount} files)`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()
