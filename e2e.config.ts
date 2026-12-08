import { web } from "@e2e-dev/web"
import type { E2EConfig } from "e2e"
import { opencodeConsole } from "e2e/oauth/opencode-console"

// Web hedefi: apps/web (Astro + /wa-admin). Referans uygulama görsel eşliği ayrı: scripts/parity/capture.mjs.
// Model: `bunx e2e login opencode-console` ile giriş; CI'da OPENCODE_API_KEY.
// Admin hesabı yalnız ortamdan: WA_USER, WA_PASS (şifre dosyaya yazılmaz, fill anında okunur).
export default {
  tests: "e2e/**/*.e2e.ts",
  targets: [
    {
      engine: web(),
      app: {
        url: "http://localhost:4321",
        command: {
          executable: "bun",
          args: ["run", "dev"],
          log: ".e2e/logs/app.log",
        },
      },
    },
  ],
  credentials: {
    admin: { username: process.env.WA_USER ?? "admin", password: () => process.env.WA_PASS ?? "" },
  },
  agents: {
    default: {
      model: opencodeConsole("go/deepseek-v4.1-flash"),
      system: "You are a thorough QA agent. Verify every outcome on screen.",
      context:
        "WordAstro is a CMS. The admin lives under /wa-admin and mirrors the reference app's screens (Posts, Pages, Media, Appearance > Widgets, Custom Fields > Field Groups).",
    },
  },
} satisfies E2EConfig
