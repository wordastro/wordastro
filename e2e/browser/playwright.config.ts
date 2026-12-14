import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { defineConfig, type TestConfigWebServer } from "@playwright/test"

// Browser end-to-end tests for the two runtime profiles (docs/19 §1 and §4).
// Tests live beside this config; the repository root is two levels up.
const root = fileURLToPath(new URL("../..", import.meta.url))

// Each run gets its own empty state so "the first user becomes an
// administrator" stays deterministic no matter what ran before.
const runDir = mkdtempSync(join(tmpdir(), "wa-e2e-"))
const nodeDbUrl = `file:${join(runDir, "wa.db")}`
const wranglerPersistDir = join(runDir, "wrangler-state")

const headed = Boolean(process.env.HEADED)
// A slow-motion factor lets a human watch the headed run; SLOW_MO overrides it.
const slowMo = Number(process.env.SLOW_MO ?? 400)

// Playwright has no per-project web server, so read `--project` from the CLI and
// start only the servers whose project was requested. No flag means both.
function requestedProjects(): Set<string> {
  const argv = process.argv
  const names: string[] = []
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === "--project" && argv[index + 1]) {
      names.push(argv[index + 1])
      index += 1
    } else if (arg.startsWith("--project=")) {
      names.push(arg.slice("--project=".length))
    }
  }
  // A setup project needs the server of its profile ("setup-node" → "node").
  return new Set(
    names.length > 0 ? names.map((name) => name.replace(/^setup-/, "")) : ["node", "cloudflare"],
  )
}

const wanted = requestedProjects()
const webServers: TestConfigWebServer[] = []

if (wanted.has("node")) {
  webServers.push({
    command: "bun --filter @wa/web build && node apps/web/dist/server/entry.mjs",
    url: "http://127.0.0.1:4410/wa-api/health",
    cwd: root,
    env: {
      PORT: "4410",
      HOST: "127.0.0.1",
      WA_DB_URL: nodeDbUrl,
      WA_SITE_URL: "http://127.0.0.1:4410",
      // Deterministic signing secret; the same throwaway value the contract tests use.
      WA_ENCRYPTION_KEY: "e2e-active,e2e-previous",
      // Loads the example content into the empty database (content.spec.ts).
      WA_SEED: "1",
    },
    reuseExistingServer: false,
    timeout: 180_000,
  })
}

if (wanted.has("cloudflare")) {
  webServers.push({
    // A separate output directory keeps the node build in apps/web/dist untouched.
    command:
      "bun run --cwd apps/web astro build --outDir ../../.e2e/cloudflare-dist && bun x wrangler dev -c e2e/browser/wrangler.jsonc --port 4411 --ip 127.0.0.1 --persist-to " +
      wranglerPersistDir,
    url: "http://127.0.0.1:4411/wa-api/health",
    cwd: root,
    env: { WA_PLATFORM: "cloudflare" },
    reuseExistingServer: false,
    timeout: 180_000,
  })
}

export default defineConfig({
  testDir: ".",
  testMatch: "**/*.spec.ts",
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  outputDir: "../../.e2e/playwright-results",
  retries: 0,
  reporter: "list",
  use: {
    headless: !headed,
    // A headed run pauses 400 ms per action by default so it can be followed.
    launchOptions: headed ? { slowMo } : {},
    // CI installs Chromium; a developer machine uses the system Chrome.
    channel: process.env.CI ? undefined : "chrome",
    // The admin follows Accept-Language when no language is chosen; keep the specs in English.
    locale: "en-US",
    trace: "on-first-retry",
  },
  projects: [
    // Signs the admin in once per profile (admin-session.ts); the profile projects depend on it.
    { name: "setup-node", testMatch: "admin.setup.ts", use: { baseURL: "http://127.0.0.1:4410" } },
    {
      name: "setup-cloudflare",
      testMatch: "admin.setup.ts",
      use: { baseURL: "http://127.0.0.1:4411" },
    },
    { name: "node", dependencies: ["setup-node"], use: { baseURL: "http://127.0.0.1:4410" } },
    {
      name: "cloudflare",
      dependencies: ["setup-cloudflare"],
      use: { baseURL: "http://127.0.0.1:4411" },
    },
  ],
  webServer: webServers,
})
