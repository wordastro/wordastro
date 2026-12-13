import { defineConfig } from "@wa/core/config"
import { cloudflare } from "@wa/platform/cloudflare"
import { node } from "@wa/platform/node"

export default defineConfig({
  platform:
    process.env.WA_PLATFORM === "cloudflare"
      ? cloudflare({ db: "DB", storage: "MEDIA", cache: "CACHE" })
      : node({
          // Browser end-to-end runs point this at a throwaway file so the first
          // sign-up deterministically becomes the administrator.
          db: { url: process.env.WA_DB_URL ?? "file:./data/wa.db" },
          storage: { kind: "local", dir: "./data/uploads" },
          cache: { kind: "memory" },
          sandbox: false,
          mail: false,
        }),
  siteUrl: process.env.WA_SITE_URL,
  trustedProxyHeaders: ["x-forwarded-for"],
})
