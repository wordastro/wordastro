#!/usr/bin/env node
// Repository text must be English. Flags Turkish letters outside the allowlist.
// Usage: node scripts/check-english.mjs
import { execFileSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const TURKISH = /[\u011f\u0131\u015f\u00e7\u00f6\u00fc\u011e\u0130\u015e\u00c7\u00d6\u00dc]/
// Translation catalogs (PO and compiled) hold the non-English admin texts by design.
const EXEMPT_PREFIXES = [
  ".claude/",
  "docs/",
  "node_modules/",
  ".orkestra/",
  "graphify-out/",
  "packages/i18n/locales/",
]
const EXEMPT_FILES = new Set(["bun.lock"])

export function TurkishMatches(text) {
  const hits = []
  text.split(/\r?\n/).forEach((line, index) => {
    if (TURKISH.test(line)) hits.push(index + 1)
  })
  return hits
}

export function isAllowed(path, allowlist) {
  return allowlist.includes(path)
}

function listFiles(root) {
  const out = execFileSync(
    "git",
    ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
    {
      cwd: root,
      encoding: "utf8",
    },
  )
  return [...new Set(out.split("\0").filter(Boolean))]
}

function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
  const allowlistPath = join(root, "scripts", "english-allowlist.json")
  const allowlist = existsSync(allowlistPath) ? JSON.parse(readFileSync(allowlistPath, "utf8")) : []
  let failures = 0
  let scanned = 0
  for (const path of listFiles(root)) {
    if (EXEMPT_FILES.has(path)) continue
    if (EXEMPT_PREFIXES.some((prefix) => path.startsWith(prefix))) continue
    if (isAllowed(path, allowlist)) continue
    // A tracked file may be deleted in the working tree before the deletion is
    // committed; `git ls-files --cached` still lists it, so skip missing paths.
    if (!existsSync(join(root, path))) continue
    const text = readFileSync(join(root, path), "utf8")
    if (text.includes("\0")) continue
    scanned += 1
    for (const line of TurkishMatches(text)) {
      console.error(`${path}:${line}: Turkish letters found; write English instead`)
      failures += 1
    }
  }
  if (failures > 0) process.exit(1)
  console.log(`check:english ok (${scanned} files)`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()
