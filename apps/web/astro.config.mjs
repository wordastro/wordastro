// @ts-check
import cloudflare from "@astrojs/cloudflare"
import node from "@astrojs/node"
import svelte from "@astrojs/svelte"
import tailwindcss from "@tailwindcss/vite"
import { defineConfig, fontProviders } from "astro/config"

const isCloudflare = process.env.WA_PLATFORM === "cloudflare"

// https://astro.build/config
export default defineConfig({
  output: "server",
  adapter: isCloudflare ? cloudflare() : node({ mode: "standalone" }),
  // Svelte islands: the block editor (docs/17 §2).
  integrations: [svelte()],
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
    plugins: [tailwindcss()],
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
