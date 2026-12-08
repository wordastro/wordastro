import { svelte } from "@sveltejs/vite-plugin-svelte"
import { svelteTesting } from "@testing-library/svelte/vite"
import { defineConfig } from "vitest/config"

// Strateji: docs/19-test-stratejisi.md. Birim testleri dosyanın yanında (*.test.ts);
// entegrasyon testleri integration-tests/ altında, her biri gerçek SQLite ve D1 (Miniflare) hedefinde.
const svelteDom = [svelte(), svelteTesting()]
const ignored = ["**/node_modules/**", "**/dist/**"]

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "unit",
          include: ["packages/**/src/**/*.test.ts"],
          exclude: [...ignored, "packages/ui/**", "packages/admin/**", "packages/editor/**"],
        },
      },
      // Depo betikleri (parity, admin-ui kapısı) için düz Node testleri.
      {
        test: {
          name: "scripts",
          include: ["scripts/**/*.test.mjs"],
        },
      },
      // Strateji, port ve hook sözleşmeleri: her uygulama aynı ortak paketi geçer.
      {
        test: {
          name: "contract",
          include: ["integration-tests/contract/__tests__/**/*.test.ts"],
        },
      },
      // HTTP'siz servis testleri; aynı gövde SQLite ve D1 hedefinde (integration-tests/helpers/targets.ts).
      {
        test: {
          name: "core",
          include: ["integration-tests/core/__tests__/**/*.test.ts"],
        },
      },
      // Hono uygulaması sunucusuz, `app.request()` ile.
      {
        test: {
          name: "api",
          include: ["integration-tests/api/__tests__/**/*.test.ts"],
        },
      },
      // Eşzamanlı çağrılar (`Promise.all`): tam olarak bir kazanan.
      {
        test: {
          name: "race",
          include: ["integration-tests/race/__tests__/**/*.test.ts"],
        },
      },
      // Bejamas UI sarmalayıcıları: jsdom + @testing-library/svelte (Svelte 5).
      {
        plugins: svelteDom,
        test: {
          name: "ui",
          environment: "jsdom",
          include: ["packages/ui/**/*.test.ts"],
          exclude: ignored,
        },
      },
      // Admin SPA ve editör: jsdom, fetch HTTP sınırında taklit edilir (API ve DB yok).
      {
        plugins: svelteDom,
        test: {
          name: "admin",
          environment: "jsdom",
          include: ["packages/admin/**/*.test.ts", "packages/editor/**/*.test.ts"],
          exclude: ignored,
        },
      },
    ],
  },
})
