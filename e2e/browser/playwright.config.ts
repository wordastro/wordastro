import { fileURLToPath } from "node:url"
import { defineConfig, type TestConfigWebServer } from "@playwright/test"

// Browser end-to-end tests for the two runtime profiles (docs/19 §1 and §4).
// Tests live beside this config; the repository root is two levels up.
const root = fileURLToPath(new URL("../..", import.meta.url))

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
  return new Set(names.length > 0 ? names : ["node", "cloudflare"])
}

const wanted = requestedProjects()
const webServers: TestConfigWebServer[] = []

if (wanted.has("node")) {
  webServers.push({
    command: "bun --filter @wa/web build && node apps/web/dist/server/entry.mjs",
    url: "http://127.0.0.1:4410/wa-api/health",
    cwd: root,
    env: { PORT: "4410", HOST: "127.0.0.1" },
    reuseExistingServer: false,
    timeout: 180_000,
  })
}

if (wanted.has("cloudflare")) {
  webServers.push({
    // A separate output directory keeps the node build in apps/web/dist untouched.
    command:
      "(cd apps/web && WA_PLATFORM=cloudflare bunx astro build --outDir ../../.e2e/cloudflare-dist) && bunx wrangler dev -c e2e/browser/wrangler.jsonc --port 4411 --ip 127.0.0.1",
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
    headless: !process.env.HEADED,
    // CI installs Chromium; a developer machine uses the system Chrome.
    channel: process.env.CI ? undefined : "chrome",
    trace: "on-first-retry",
  },
  projects: [
    { name: "node", use: { baseURL: "http://127.0.0.1:4410" } },
    { name: "cloudflare", use: { baseURL: "http://127.0.0.1:4411" } },
  ],
  webServer: webServers,
})
