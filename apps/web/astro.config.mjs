// @ts-check
import cloudflare from "@astrojs/cloudflare"
import node from "@astrojs/node"
import svelte from "@astrojs/svelte"
import tailwindcss from "@tailwindcss/vite"
import { defineConfig } from "astro/config"

const isCloudflare = process.env.WA_PLATFORM === "cloudflare"

// https://astro.build/config
export default defineConfig({
  output: "server",
  adapter: isCloudflare ? cloudflare() : node({ mode: "standalone" }),
  // Svelte islands: the block editor (docs/17 §2).
  integrations: [svelte()],
  vite: {
    plugins: [tailwindcss()],
    define: {
      "process.env.WA_PLATFORM": JSON.stringify(process.env.WA_PLATFORM ?? "node"),
    },
    ssr: {
      // libSQL loads a native .node binding; keep it out of the server bundle.
      external: ["@libsql/client", "libsql"],
    },
  },
})
