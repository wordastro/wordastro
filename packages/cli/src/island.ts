// Island build for template components (docs/21 §10.1): compile a Svelte component and bundle it
// with the Svelte runtime into one browser ES module uploaded as `islands/<name>.js`.
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, resolve } from "node:path"
import { islandAssetPath } from "@wa/component-template"
import { rolldown } from "rolldown"
import { compile } from "svelte/compiler"

const require = createRequire(import.meta.url)
const svelteDir = dirname(require.resolve("svelte/package.json"))
interface ExportTarget {
  browser?: string
  "svelte-custom-renderer"?: string
  import?: string
  default?: string
}
const sveltePkg = JSON.parse(readFileSync(resolve(svelteDir, "package.json"), "utf8")) as {
  exports?: Record<string, string | ExportTarget>
}
/** Resolve Svelte's browser client entry even when the island lives outside the monorepo. */
function resolveSvelte(source: string): string | null {
  if (source !== "svelte" && !source.startsWith("svelte/")) return null
  const key = source === "svelte" ? "." : `./${source.slice("svelte/".length)}`
  const entry = sveltePkg.exports?.[key]
  const target =
    typeof entry === "string"
      ? entry
      : (entry?.browser ?? entry?.["svelte-custom-renderer"] ?? entry?.default ?? entry?.import)
  return target ? resolve(svelteDir, target) : null
}

export interface BuiltAsset {
  path: string
  content: string
  contentType: string
}

export async function buildIsland(
  specifier: string,
  file: string,
  name: string,
): Promise<BuiltAsset> {
  const target = resolve(file, "..", specifier)
  if (!target.endsWith(".svelte")) throw new Error(`Island ${name} must be a .svelte component`)
  const entryId = `\0wa-island:${name}`
  const entry = `
import { mount } from "svelte";
import Component from ${JSON.stringify(target)};
const NAME = ${JSON.stringify(name)};
function boot() {
  for (const el of document.querySelectorAll("wa-island")) {
    if (el.getAttribute("component") !== NAME || el.dataset.waMounted) continue;
    el.dataset.waMounted = "1";
    let props = {};
    try { props = JSON.parse(el.getAttribute("props") || "{}"); } catch {}
    mount(Component, { target: el, props });
  }
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();
`
  const bundle = await rolldown({
    input: entryId,
    plugins: [
      {
        name: "wa-island",
        resolveId(id) {
          if (id === entryId) return entryId
          return resolveSvelte(id)
        },
        load(id) {
          return id === entryId ? entry : null
        },
        transform(code, id) {
          if (!id.endsWith(".svelte")) return null
          const compiled = compile(code, { generate: "client", filename: id, css: "injected" })
          return { code: compiled.js.code, map: null }
        },
      },
    ],
  })
  try {
    const { output } = await bundle.generate({ format: "esm", minify: true })
    const chunk = output.find((item) => item.type === "chunk")
    if (!chunk || chunk.type !== "chunk") throw new Error(`Island ${name} produced no code`)
    return {
      path: islandAssetPath(name),
      content: chunk.code,
      contentType: "text/javascript; charset=utf-8",
    }
  } finally {
    await bundle.close()
  }
}

export function readSource(path: string): string {
  return readFileSync(path, "utf8")
}
