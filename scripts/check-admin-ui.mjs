#!/usr/bin/env node
// Admin UI sözleşmesini korur (docs/01 §1, docs/08): yalnız Bejamas UI / @wa/ui bileşenleri ve
// tema token'ları; ham renk, arbitrary renk sınıfı, style= özniteliği, <style> bloğu ve ayrı
// .css dosyası (global.css hariç) yok. Düz Node, bağımlılık yok.
// Kullanım: node scripts/check-admin-ui.mjs [dizin...]  (varsayılan: packages/{admin,editor,ui}/src)
import { readdirSync, readFileSync, statSync } from "node:fs"
import { basename, dirname, join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const SOURCE = /\.(ts|js|svelte|astro)$/
const TEST = /\.(test|spec)\./
// Belgelerde (08 §2.1) tek istisna global.css; brifteki globals.css yazımı da kabul edilir.
const ALLOWED_CSS = new Set(["global.css", "globals.css", "theme.css"])
const DEFAULT_DIRS = ["packages/ui/src", "packages/ui-preset/src", "apps/web/src"]

// Kısa, açık liste: Bejamas UI'ın (@wa/ui sarmalayıcıları) zaten verdiğini çoğaltan kütüphaneler.
const BANNED_IMPORTS = [
  ["bits-ui", "@wa/ui üzerinden kullan"],
  ["@melt-ui/", "@wa/ui üzerinden kullan"],
  ["shadcn-svelte", "@wa/ui bileşenlerini kullan"],
  ["flowbite-svelte", "@wa/ui bileşenlerini kullan"],
  ["flowbite", "@wa/ui bileşenlerini kullan"],
  ["@skeletonlabs/", "@wa/ui bileşenlerini kullan"],
  ["daisyui", "@wa/ui bileşenlerini kullan"],
  ["@smui/", "@wa/ui bileşenlerini kullan"],
  ["carbon-components-svelte", "@wa/ui bileşenlerini kullan"],
  ["sveltestrap", "@wa/ui bileşenlerini kullan"],
  ["@radix-ui/", "@wa/ui bileşenlerini kullan"],
  ["@headlessui/", "@wa/ui bileşenlerini kullan"],
  ["@mui/", "@wa/ui bileşenlerini kullan"],
  ["antd", "@wa/ui bileşenlerini kullan"],
]

const IMPORT =
  /(?:^|[\s;])(?:import|export)\s[^"']*?from\s*["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)|^\s*import\s*["']([^"']+)["']/gm
const RAW_COLOR_FN = /\b(?:rgb|rgba|hsl|hsla|oklch|oklab|lab|lch|hwb|color)\(/i
const RAW_HEX = /#[0-9a-f]{3,8}\b/gi
// `bg-[#fff]`, `text-[rgb(...)]`, `border-[color:var(--x)]`: renk taşıyan arbitrary değer.
const ARBITRARY_COLOR =
  /\b[a-z-]+-\[(?:#|(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb|color)\(|color:)[^\]]*\]/gi
const STYLE_BLOCK = /<style\b/i
const STYLE_ATTR = /(?:^|[\s<])style\s*=\s*["'{]/

/** `@melt-ui/` kapsamı eşler; `flowbite` aynı zamanda `flowbite/x` eşler ama `flowbite-svelte` değil. */
function matchesPackage(spec, entry) {
  const name = entry.replace(/\/$/, "")
  return spec === name || spec.startsWith(`${name}/`)
}

function importSpecs(line) {
  const specs = []
  for (const match of line.matchAll(IMPORT)) specs.push(match[1] ?? match[2] ?? match[3])
  return specs
}

/** `href="#feed"`, `to="#add"` veya `/docs#add` içindeki `#...` URL parçasıdır, renk değil. */
function isUrlFragment(line, index) {
  const before = line.slice(0, index)
  return /(?:href|to)\s*=\s*["'][^"']*$/.test(before) || before.endsWith("/")
}

/** Tek dosyanın metnini tarar; `{ line, reason }` listesi döner (boş = temiz). */
export function scanText(text) {
  const hits = []
  text.split(/\r?\n/).forEach((line, index) => {
    const lineNo = index + 1
    for (const spec of importSpecs(line)) {
      const banned = BANNED_IMPORTS.find(([entry]) => matchesPackage(spec, entry))
      if (banned) hits.push({ line: lineNo, reason: `yasak UI import'u "${spec}" (${banned[1]})` })
    }
    const arbitrary = [...line.matchAll(ARBITRARY_COLOR)]
    for (const match of arbitrary) {
      hits.push({ line: lineNo, reason: `arbitrary renk sınıfı "${match[0]}"` })
    }
    // Arbitrary renk sınıfının içindeki hex/rgb ikinci kez raporlanmaz.
    const inside = (index) =>
      arbitrary.some((m) => index >= m.index && index < m.index + m[0].length)
    const color = line.match(RAW_COLOR_FN)
    if (color && !inside(color.index))
      hits.push({ line: lineNo, reason: `ham renk değeri "${color[0]}"` })
    for (const match of line.matchAll(RAW_HEX)) {
      if (!isUrlFragment(line, match.index) && !inside(match.index)) {
        hits.push({ line: lineNo, reason: `ham renk değeri "${match[0]}"` })
      }
    }
    if (STYLE_BLOCK.test(line)) hits.push({ line: lineNo, reason: "<style> bloğu" })
    if (STYLE_ATTR.test(line)) hits.push({ line: lineNo, reason: "style= özniteliği" })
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
    hits.push({ line: lineAt(match.index), reason: "@utility kullanılmaz" })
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
      reason: `ham CSS bildirimi "${property}: ${value}"`,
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

/** Verilen dizinlerin tamamını tarar; `{ hits: [{ file, line, reason }], fileCount }` döner. */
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
          reason: "ayrı .css dosyası (yalnız global.css; stil Tailwind sınıfıyla)",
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
  console.log(`check:admin-ui ok (${fileCount} dosya)`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()
