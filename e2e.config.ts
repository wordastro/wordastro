import { web } from "@e2e-dev/web"
import type { E2EConfig } from "e2e"
import { opencodeConsole } from "e2e/oauth/opencode-console"

// Web target: apps/web (Astro + /wa-admin). Visual parity against the reference app is separate: scripts/parity/capture.mjs.
// Model: sign in with `bunx e2e login opencode-console`; OPENCODE_API_KEY in CI.
// Admin account comes from the environment only: WA_USER, WA_PASS (the password is never written to disk; it is read when filled).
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
          // Throwaway signing secret (same as e2e/browser); auth refuses to start without one.
          env: { WA_ENCRYPTION_KEY: "e2e-active,e2e-previous" },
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
