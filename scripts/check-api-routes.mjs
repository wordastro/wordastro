#!/usr/bin/env node
// Compares `hono routes --verbose` with packages/api/public-routes.json.
// Any /wa-api route not listed there must carry auth middleware (docs/16 §5.3).
// Usage: node scripts/check-api-routes.mjs
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

/** A handler is guarded when a middleware named `auth*` sits on the same method and path. */
export function findUnguarded(routes, publicRoutes) {
  const allowed = new Set(publicRoutes)
  const guarded = new Set(
    routes
      .filter((route) => route.isMiddleware && route.name.toLowerCase().includes("auth"))
      .map((route) => `${route.method} ${route.path}`),
  )
  return routes.filter(
    (route) =>
      route.path.startsWith("/wa-api") &&
      !route.isMiddleware &&
      !route.name.includes("auth") &&
      !guarded.has(`${route.method} ${route.path}`) &&
      !allowed.has(route.path),
  )
}

function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
  const apiDir = join(root, "packages", "api")
  const publicRoutes = JSON.parse(readFileSync(join(apiDir, "public-routes.json"), "utf8"))
  const raw = execFileSync("bun", ["x", "hono", "routes", "--verbose"], {
    cwd: apiDir,
    encoding: "utf8",
  })
  const parsed = JSON.parse(raw)
  if (!parsed.ok) {
    console.error(`routes command failed: ${parsed.error?.message ?? raw}`)
    process.exit(1)
  }
  const unguarded = findUnguarded(parsed.data.routes, publicRoutes)
  for (const route of unguarded) {
    console.error(`${route.method} ${route.path}: missing auth middleware and not public`)
  }
  if (unguarded.length > 0) process.exit(1)
  console.log(`check:api-routes ok (${parsed.data.routes.length} routes)`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()
