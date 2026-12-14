// Shared test helpers: fixture loading and compiling that fails loudly.
import { readFileSync } from "node:fs"
import { compileTemplate } from "./compile.ts"
import { type ResolveComponent, renderTemplate } from "./render.ts"
import type { TemplateDocument } from "./schema.ts"

export const fixture = (name: string) =>
  readFileSync(new URL(`./fixtures/${name}.astro`, import.meta.url), "utf8")

export function compileOk(source: string): TemplateDocument {
  const result = compileTemplate(source)
  if (!result.ok) throw new Error(JSON.stringify(result.errors))
  return result.doc
}

const compiled = new Map<string, TemplateDocument>()

/** Resolves `site/<Name>` to the compiled fixture of the same name (compiled once). */
export const fixtureResolver: ResolveComponent = (name) => {
  const file = name.replace(/^site\//, "")
  const doc = compiled.get(file) ?? compileOk(fixture(file))
  compiled.set(file, doc)
  return (props, slots) => renderTemplate(doc, props, slots, fixtureResolver)
}

/** Whitespace- and comment-insensitive HTML for comparisons. */
export const normalize = (html: string) =>
  html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\s+/g, " ")
    .replace(/>\s+</g, "><")
    .replace(/>\s+/g, ">")
    .replace(/\s+</g, "<")
    .trim()
