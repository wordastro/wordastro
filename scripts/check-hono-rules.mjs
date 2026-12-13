#!/usr/bin/env node
// Guards the Hono v5 rules from docs/16 §7: no runtime subpath imports,
// no `app.mount(`, no `req.routePath`, and no untyped `c.req.json()`.
// Usage: node scripts/check-hono-rules.mjs
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { dirname, extname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const SOURCE_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".svelte", ".astro"])
const EXEMPT_PREFIXES = [".claude/", "docs/", "node_modules/", ".orkestra/"]
const EXEMPT_FILES = new Set(["bun.lock"])

const RULES = [
  {
    id: "runtime-subpath",
    regex:
      /(?:from\s*|import\s*\(\s*)["']hono\/(cloudflare-workers|bun|deno|vercel|netlify|aws-lambda|lambda-edge|service-worker|cloudflare-pages)["']/g,
    hint: "runtime adapters are separate @hono/* packages",
  },
  { id: "app-mount", regex: /\bapp\s*\.\s*mount\s*\(/g, hint: "use mount() from hono/mount" },
  {
    id: "req-route-path",
    regex: /\breq\s*\.\s*routePath\b/g,
    hint: "use routePath(c) from hono/route",
  },
  {
    id: "untyped-json",
    regex: /\bc\s*\.\s*req\s*\.\s*json\s*\(/g,
    hint: "use zValidator + c.req.valid()",
  },
]

export function scanHonoRules(text) {
  const hits = []
  text.split(/\r?\n/).forEach((line, index) => {
    for (const rule of RULES) {
      rule.regex.lastIndex = 0
      if (rule.regex.test(line)) hits.push({ line: index + 1, rule: rule.id, hint: rule.hint })
    }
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
  let failures = 0
  let scanned = 0
  for (const path of listFiles(root)) {
    if (EXEMPT_FILES.has(path)) continue
    if (EXEMPT_PREFIXES.some((prefix) => path.startsWith(prefix))) continue
    if (path.startsWith("scripts/")) continue
    if (!SOURCE_EXTENSIONS.has(extname(path))) continue
    const text = readFileSync(join(root, path), "utf8")
    if (text.includes("\0")) continue
    scanned += 1
    for (const hit of scanHonoRules(text)) {
      console.error(`${path}:${hit.line}: forbidden Hono pattern (${hit.rule}): ${hit.hint}`)
      failures += 1
    }
  }
  if (failures > 0) process.exit(1)
  console.log(`check:hono ok (${scanned} files)`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()
