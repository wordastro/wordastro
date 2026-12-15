// @ts-check

import { fileURLToPath } from "node:url"
import cloudflare from "@astrojs/cloudflare"
import node from "@astrojs/node"
import svelte from "@astrojs/svelte"
import tailwindcss from "@tailwindcss/vite"
import { waComponents } from "@wa/components/plugin"
import { defineConfig, fontProviders } from "astro/config"
import { markdownConfig } from "./src/lib/markdown-config.ts"

const isCloudflare = process.env.WA_PLATFORM === "cloudflare"

// https://astro.build/config
export default defineConfig({
  output: "server",
  adapter: isCloudflare ? cloudflare() : node({ mode: "standalone" }),
  // Svelte islands: the block editor (docs/17 §2).
  integrations: [svelte()],
  // One Markdown pipeline for DB entries and Astro content (docs/05 §6).
  markdown: markdownConfig,
  // Self-hosted fonts (docs/08 §2); the default theme's body font backs the editor canvas.
  fonts: [
    {
      provider: fontProviders.local(),
      name: "Manrope",
      cssVariable: "--wa-font-body",
      fallbacks: ["ui-sans-serif", "system-ui"],
      options: {
        variants: [
          {
            src: ["./src/assets/fonts/manrope/Manrope-VariableFont_wght.woff2"],
            weight: "200 800",
            style: "normal",
          },
        ],
      },
    },
  ],
  vite: {
    plugins: [
      waComponents({
        root: fileURLToPath(new URL(".", import.meta.url)),
        themes: {
          twentyfive: fileURLToPath(new URL("../../themes/twentyfive/components", import.meta.url)),
        },
      }),
      tailwindcss(),
    ],
    resolve: {
      alias: [
        {
          // Keep Astro's unused Shiki/Oniguruma highlighter out of the Workers bundle.
          find: "@astrojs/internal-helpers/shiki",
          replacement: fileURLToPath(new URL("./src/lib/no-astro-shiki.ts", import.meta.url)),
        },
        {
          // Same for Prism, which @astrojs/markdown-remark imports even when unused.
          find: "@astrojs/prism/dist/highlighter",
          replacement: fileURLToPath(new URL("./src/lib/no-astro-prism.ts", import.meta.url)),
        },
      ],
    },
    define: {
      "process.env.WA_PLATFORM": JSON.stringify(process.env.WA_PLATFORM ?? "node"),
    },
    ssr: {
      // libSQL loads a native .node binding; keep it out of the server bundle.
      external: ["@libsql/client", "libsql"],
      // Workspace packages ship TypeScript source. Astro's dependency crawl lists the deps of
      // `@wa/admin` (an Astro package) as dev externals, which makes Node import their .ts natively.
      noExternal: [/^@wa\//],
    },
  },
})
