import { svelte } from "@sveltejs/vite-plugin-svelte"
import { svelteTesting } from "@testing-library/svelte/vite"
import { defineConfig } from "vitest/config"

// Strategy: docs/19-test-stratejisi.md. Unit tests sit next to their file (*.test.ts);
// integration tests live under integration-tests/, each against real SQLite and D1 (Miniflare).
const svelteDom = [svelte(), svelteTesting()]
// Miniflare D1 runs get slow when the whole suite shares the CPU; 5 s flaked.
const slowDb = { testTimeout: 20_000 }
const ignored = ["**/node_modules/**", "**/dist/**", "e2e/**"]

export default defineConfig({
  test: {
    // Each D1 test file starts its own Miniflare; too many at once drop connections under load.
    maxWorkers: 4,
    projects: [
      {
        test: {
          name: "unit",
          include: ["packages/**/src/**/*.test.ts", "apps/web/src/lib/**/*.test.ts"],
          exclude: [...ignored, "packages/ui/**", "packages/admin/**", "packages/editor/**"],
        },
      },
      // Plain Node tests for repository scripts (parity, admin UI gate).
      {
        test: {
          name: "scripts",
          include: ["scripts/**/*.test.mjs"],
        },
      },
      // Strategy, port and hook contracts: every implementation passes the same shared suite.
      {
        test: {
          name: "contract",
          ...slowDb,
          include: ["integration-tests/contract/__tests__/**/*.test.ts"],
        },
      },
      // Service tests without HTTP; the same body runs on SQLite and D1 (integration-tests/helpers/targets.ts).
      {
        test: {
          name: "core",
          ...slowDb,
          include: ["integration-tests/core/__tests__/**/*.test.ts"],
        },
      },
      // Hono app without a server, through `app.request()`.
      {
        test: {
          name: "api",
          ...slowDb,
          include: ["integration-tests/api/__tests__/**/*.test.ts"],
        },
      },
      // Concurrent calls (`Promise.all`): exactly one winner.
      {
        test: {
          name: "race",
          ...slowDb,
          include: ["integration-tests/race/__tests__/**/*.test.ts"],
        },
      },
      // Bejamas UI wrappers: jsdom + @testing-library/svelte (Svelte 5).
      {
        plugins: svelteDom,
        test: {
          name: "ui",
          environment: "jsdom",
          include: ["packages/ui/**/*.test.ts"],
          exclude: ignored,
        },
      },
      // Admin SPA and editor: jsdom, fetch mocked at the HTTP boundary (no API or DB).
      {
        plugins: svelteDom,
        test: {
          name: "admin",
          environment: "jsdom",
          include: ["packages/admin/**/*.test.ts", "packages/editor/**/*.test.ts"],
          exclude: ignored,
          // The editor's Lucide icons ship as .svelte files, which Node cannot load unbundled.
          server: { deps: { inline: ["@lucide/svelte"] } },
        },
      },
    ],
  },
})
