// Build-time discovery of project `.astro` components (docs/21 §2–3): reads `src/components`
// recursively, extracts `interface Props` through the Astro compiler and merges sidecar
// `<Name>.fields.ts` overrides. Runs in Node only (Vite config/build), never in the Worker.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative, resolve, sep } from "node:path"
import { extractProps } from "@wa/component-template/compile"
import * as ts from "typescript"
import { applyFieldOverrides, type ComponentMeta, type FieldOverrides } from "./index.ts"

const DEFAULT_SKIP = new Set(["admin", "site", "ui-showcase"])
const META_KEYS = new Set(["category", "icon", "overrides", "label", "description", "fields"])

function evaluate(node: ts.Expression): unknown {
  if (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node)
  ) {
    return evaluate(node.expression)
  }
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text
  if (ts.isNumericLiteral(node)) return Number(node.text)
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false
  if (node.kind === ts.SyntaxKind.NullKeyword) return null
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken) {
    const value = evaluate(node.operand)
    return typeof value === "number" ? -value : undefined
  }
  if (ts.isArrayLiteralExpression(node)) {
    return node.elements.map((element) =>
      ts.isSpreadElement(element) ? undefined : evaluate(element),
    )
  }
  if (ts.isObjectLiteralExpression(node)) {
    const out: Record<string, unknown> = {}
    for (const property of node.properties) {
      if (ts.isPropertyAssignment(property)) {
        const key = property.name
        const name = ts.isIdentifier(key) || ts.isStringLiteral(key) ? key.text : undefined
        if (name) out[name] = evaluate(property.initializer)
      } else if (ts.isShorthandPropertyAssignment(property)) {
        out[property.name.text] = undefined
      }
    }
    return out
  }
  return undefined
}

/** Reads the literal object passed to `defineFields({...})` in a sidecar `.fields.ts`. */
export function parseFieldsSource(source: string, filename = "fields.ts"): FieldOverrides {
  const file = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  let found: unknown
  const visit = (node: ts.Node): void => {
    if (found !== undefined) return
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "defineFields" &&
      node.arguments[0]
    ) {
      found = evaluate(node.arguments[0])
      return
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  if (!found || typeof found !== "object" || Array.isArray(found)) return {}
  const record = found as Record<string, unknown>
  let raw: unknown = record
  if ("fields" in record) {
    raw = record.fields
  } else {
    raw = Object.fromEntries(Object.entries(record).filter(([key]) => !META_KEYS.has(key)))
  }
  const out: FieldOverrides = {}
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (
        item &&
        typeof item === "object" &&
        typeof (item as { name?: unknown }).name === "string"
      ) {
        const { name, ...rest } = item as Record<string, unknown>
        out[String(name)] = rest as Partial<FieldOverrides[string]>
      }
    }
  } else if (raw && typeof raw === "object") {
    for (const [name, value] of Object.entries(raw as Record<string, unknown>)) {
      if (value && typeof value === "object" && !Array.isArray(value)) {
        out[name] = value as Partial<FieldOverrides[string]>
      }
    }
  }
  return out
}

/** Slot names used in a template: default for `<slot />`, plus every named `<slot name="…">`. */
export function extractSlots(source: string): string[] {
  const body = source.replace(/^---[\s\S]*?---/, "")
  const slots = new Set<string>()
  const pattern = /<slot\b([^>]*)>/g
  for (const match of body.matchAll(pattern)) {
    const name = /\bname\s*=\s*["'{]([^"'}]+)["'}]/.exec(match[1] ?? "")?.[1]
    slots.add(name?.trim() || "default")
  }
  return [...slots]
}

function listAstro(dir: string, skip: Set<string>): string[] {
  if (!existsSync(dir)) return []
  const out: string[] = []
  for (const entry of readdirSync(dir).sort()) {
    const full = join(dir, entry)
    const stats = statSync(full)
    if (stats.isDirectory()) {
      if (!skip.has(entry)) out.push(...listAstro(full, skip))
    } else if (entry.endsWith(".astro")) {
      out.push(full)
    }
  }
  return out
}

export interface ScanOptions {
  /** Application root (`apps/web`); paths in the catalog are relative to it. */
  root: string
  /** Component folder; defaults to `<root>/src/components`. */
  dir?: string
  /** Top-level folder names skipped inside the component folder. */
  skip?: string[]
  /** Catalog namespace: project components are `site/*`, theme components are `theme/*`. */
  namespace?: "site" | "theme"
}

/** Scans project components into catalog metadata (sorted by catalog name). */
export function scanComponents(options: ScanOptions): ComponentMeta[] {
  const dir = resolve(options.dir ?? join(options.root, "src/components"))
  const skip = new Set(options.skip ?? DEFAULT_SKIP)
  const byName = new Map<string, ComponentMeta>()
  for (const file of listAstro(dir, skip)) {
    const base =
      file
        .split(sep)
        .pop()
        ?.replace(/\.astro$/, "") ?? ""
    if (!/^[A-Za-z][\w-]{0,62}$/.test(base)) continue
    const name = `${options.namespace ?? "site"}/${base}`
    if (byName.has(name)) continue
    const source = readFileSync(file, "utf8")
    let props = extractProps(source)
    const sidecar = join(file.slice(0, -".astro".length) + ".fields.ts")
    if (existsSync(sidecar)) {
      props = applyFieldOverrides(props, parseFieldsSource(readFileSync(sidecar, "utf8"), sidecar))
    }
    const folder = relative(dir, file)
    const group = folder.includes(sep) ? folder.split(sep)[0] : undefined
    byName.set(name, {
      name,
      label: base,
      ...(group ? { group } : {}),
      path: relative(options.root, file).split(sep).join("/"),
      file,
      props,
      slots: extractSlots(source),
    })
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name))
}
