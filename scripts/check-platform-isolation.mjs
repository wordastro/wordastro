#!/usr/bin/env node
// Çekirdek paketler platforma özel import etmemeli (docs/02 §1).
// `packages/platform` dışındaki packages/*/src içinde `cloudflare:` import'u ya da `env.DB` yasak.
import { readdirSync, readFileSync } from "node:fs"
import { dirname, extname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const SOURCE_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".svelte", ".astro"])
const EXCLUDED_DIRS = new Set(["node_modules", "dist", "build"])

const PATTERNS = [
  { id: "cloudflare-import", regex: /(?:from\s*|import\s*\(\s*)["']cloudflare:/g },
  { id: "env-db", regex: /\benv\s*\.\s*DB\b/g },
]

/** Satır bazında yasak desen eşleşmelerini döndürür. */
export function scanSource(text) {
  const hits = []
  text.split(/\r?\n/).forEach((line, index) => {
    for (const pattern of PATTERNS) {
      pattern.regex.lastIndex = 0
      if (pattern.regex.test(line)) hits.push({ line: index + 1, rule: pattern.id })
    }
  })
  return hits
}

export function listSourceFiles(root) {
  const files = []
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!EXCLUDED_DIRS.has(entry.name)) walk(join(dir, entry.name))
      } else if (SOURCE_EXTENSIONS.has(extname(entry.name))) {
        files.push(join(dir, entry.name))
      }
    }
  }
  walk(root)
  return files
}

function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
  const packagesDir = join(root, "packages")
  let failures = 0
  let scanned = 0
  for (const entry of readdirSync(packagesDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === "platform" || EXCLUDED_DIRS.has(entry.name)) continue
    const srcDir = join(packagesDir, entry.name, "src")
    let files
    try {
      files = listSourceFiles(srcDir)
    } catch {
      continue
    }
    for (const file of files) {
      scanned += 1
      for (const hit of scanSource(readFileSync(file, "utf8"))) {
        console.error(
          `${file.slice(root.length + 1)}:${hit.line}: yasak platform bağımlılığı (${hit.rule})`,
        )
        failures += 1
      }
    }
  }
  if (failures > 0) process.exit(1)
  console.log(`check:platform ok (${scanned} dosya)`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()
