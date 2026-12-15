// `wa component push`: compile one `.astro` file to a template document, build its island/script
// assets and upload the versioned component through the admin API (docs/21 §10.2).
import { createHash } from "node:crypto"
import { readdir, stat } from "node:fs/promises"
import { basename, join } from "node:path"
import type { TemplateDocument } from "@wa/component-template"
import { scriptAssetPath } from "@wa/component-template"
import { compileTemplate } from "@wa/component-template/compile"
import { type BuiltAsset, buildIsland, readSource } from "./island.ts"

export const COMPONENT_NAME = /^(theme|site)\/[A-Za-z][\w-]{0,62}$/

export interface PushOptions {
  baseUrl: string
  token: string
  name?: string
  sourceHash?: string
}

export interface ComponentSummary {
  name: string
  label: string
  description: string | null
  version: number
  hash: string
  updatedAt: string
}

export type PushOutcome =
  | {
      ok: true
      status: "pushed"
      component: ComponentSummary
      unchanged: boolean
    }
  | {
      ok: true
      status: "needs-deploy"
      name: string
      errors: { line: number; column: number; message: string }[]
    }

export function componentName(file: string, explicit?: string): string {
  if (explicit) {
    if (!COMPONENT_NAME.test(explicit)) throw new Error("Use theme/<Name> or site/<Name>.")
    return explicit
  }
  const base = basename(file).replace(/\.(astro|svelte)$/, "")
  if (!/^[A-Za-z][\w-]{0,62}$/.test(base)) throw new Error(`Invalid component file name: ${base}`)
  const normalized = file.replaceAll("\\", "/")
  return `${normalized.includes("/themes/") || normalized.startsWith("themes/") ? "theme" : "site"}/${base}`
}

export async function preparePush(
  file: string,
  nameOption?: string,
): Promise<
  | {
      status: "needs-deploy"
      name: string
      errors: { line: number; column: number; message: string }[]
    }
  | {
      status: "ready"
      name: string
      document: TemplateDocument
      assets: BuiltAsset[]
      source: string
      sourceHash: string
    }
> {
  const source = readSource(file)
  const name = componentName(file, nameOption)
  const compiled = compileTemplate(source)
  if (!compiled.ok) {
    if (compiled.needsDeploy) {
      return { status: "needs-deploy", name, errors: compiled.errors }
    }
    throw new Error(JSON.stringify(compiled.errors))
  }
  const assets: BuiltAsset[] = []
  const builtIslands = new Set<string>()
  for (const [index, asset] of compiled.doc.assets.entries()) {
    if (asset.kind === "island") {
      if (builtIslands.has(asset.name)) continue
      builtIslands.add(asset.name)
      assets.push(await buildIsland(asset.specifier, file, asset.name))
    } else if (asset.kind === "script" && asset.code) {
      assets.push({
        path: scriptAssetPath(index),
        content: asset.code,
        contentType: "text/javascript; charset=utf-8",
      })
    }
  }
  return {
    status: "ready",
    name,
    document: compiled.doc,
    assets,
    source,
    sourceHash: createHash("sha256").update(source).digest("hex").slice(0, 16),
  }
}

export async function pushFile(file: string, options: PushOptions): Promise<PushOutcome> {
  const prepared = await preparePush(file, options.name)
  if (prepared.status === "needs-deploy") {
    return { ok: true, status: "needs-deploy", name: prepared.name, errors: prepared.errors }
  }
  const response = await fetch(`${options.baseUrl.replace(/\/+$/, "")}/wa-api/components`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${options.token}`,
    },
    body: JSON.stringify({
      name: prepared.name,
      document: prepared.document,
      assets: prepared.assets.map(({ path, content, contentType }) => ({
        path,
        content,
        contentType,
      })),
      sourceHash: options.sourceHash ?? prepared.sourceHash,
      source: prepared.source,
    }),
  })
  const body = (await response.json().catch(() => null)) as {
    success?: boolean
    data?: { component: ComponentSummary; unchanged: boolean }
    error?: { code?: string; message?: string; fields?: Record<string, string> }
  } | null
  if (!response.ok || !body?.success || !body.data) {
    const fields = body?.error?.fields
    const detail = fields
      ? ` (${Object.entries(fields)
          .map(([k, v]) => `${k}: ${v}`)
          .join("; ")})`
      : ""
    throw new Error(
      body?.error?.message
        ? `${body.error.message}${detail}`
        : `Component upload failed with HTTP ${response.status}`,
    )
  }
  return {
    ok: true,
    status: "pushed",
    component: body.data.component,
    unchanged: body.data.unchanged,
  }
}

export async function listAstroFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true })
  const out: string[] = []
  for (const entry of entries) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...(await listAstroFiles(path)))
    else if (entry.isFile() && entry.name.endsWith(".astro")) out.push(path)
  }
  return out.sort()
}

export async function devLive(
  dir: string,
  options: PushOptions & { intervalMs?: number; once?: boolean; log?: (line: string) => void },
  stop: () => boolean = () => false,
): Promise<void> {
  const log = options.log ?? ((line: string) => console.log(line))
  const seen = new Map<string, string>()
  const interval = options.intervalMs ?? 500
  const scan = async () => {
    for (const file of await listAstroFiles(dir)) {
      const info = await stat(file)
      const stamp = `${info.mtimeMs}:${info.size}`
      if (seen.get(file) === stamp) continue
      seen.set(file, stamp)
      try {
        const outcome = await pushFile(file, options)
        if (outcome.status === "needs-deploy") {
          log(`Needs deploy (D): ${file}`)
          for (const error of outcome.errors) {
            log(`  ${file}:${error.line}:${error.column} ${error.message}`)
          }
        } else {
          log(
            `${outcome.unchanged ? "Unchanged" : `Pushed v${outcome.component.version}`}: ${file} (${outcome.component.name})`,
          )
        }
      } catch (error) {
        log(`Failed: ${file}: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
  }
  await scan()
  if (options.once) return
  while (!stop()) {
    await new Promise((resolve) => setTimeout(resolve, interval))
    if (stop()) break
    await scan()
  }
}
