#!/usr/bin/env node
// Guards tracked and newly added files against internal reference/brand names.
// The blocklist itself is local and gitignored: .names-blocklist (one word per line, # comments allowed).
// Usage: node scripts/check-names.mjs
import { execFileSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const EXEMPT_DIRS = ["docs/", ".orkestra/", "node_modules/"]
const EXEMPT_FILES = new Set(["bun.lock"])
const SKILLS_PREFIX = ".claude/skills/"
const OWN_SKILL_PREFIX = ".claude/skills/tests/wordastro-testing/"

export function isExempt(path) {
  if (EXEMPT_FILES.has(path)) return true
  if (EXEMPT_DIRS.some((dir) => path.startsWith(dir))) return true
  // Third-party skills are exempt; only the project's own testing skill is scanned.
  if (path.startsWith(SKILLS_PREFIX) && !path.startsWith(OWN_SKILL_PREFIX)) return true
  return false
}

export function parseBlocklist(text) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim().toLowerCase())
    .filter((line) => line.length > 0 && !line.startsWith("#"))
}

/** Returns { line, word, field? } for the file name and each matching line. */
export function scanText(path, text, words) {
  const hits = []
  const lowerPath = path.toLowerCase()
  for (const word of words) {
    if (lowerPath.includes(word)) hits.push({ line: 1, word, field: "dosya adı" })
  }
  text.split(/\r?\n/).forEach((line, index) => {
    const lower = line.toLowerCase()
    for (const word of words) if (lower.includes(word)) hits.push({ line: index + 1, word })
  })
  return hits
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
  const blocklistPath = join(root, ".names-blocklist")
  if (!existsSync(blocklistPath)) {
    console.log("check:names skipped (no .names-blocklist)")
    return
  }
  const words = parseBlocklist(readFileSync(blocklistPath, "utf8"))
  if (words.length === 0) {
    console.log("check:names skipped (empty .names-blocklist)")
    return
  }
  const files = listFiles(root)
  let failures = 0
  let scanned = 0
  for (const path of files) {
    if (isExempt(path)) continue
    let text
    try {
      text = readFileSync(join(root, path), "utf8")
    } catch {
      continue
    }
    if (text.includes("\0")) continue
    scanned += 1
    for (const hit of scanText(path, text, words)) {
      const field = hit.field ? ` (${hit.field})` : ""
      console.error(`${path}:${hit.line}: yasak kelime "${hit.word}"${field}`)
      failures += 1
    }
  }
  if (failures > 0) process.exit(1)
  console.log(`check:names ok (${scanned} dosya)`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()
