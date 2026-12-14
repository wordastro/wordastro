// Runtime delta CSS (docs/08 §2.3): classes found in content but missing from the build CSS are
// compiled with Tailwind's own compile(). Wiring the result into site responses (ObjectStorage +
// <WaHead> link) and into the editor Web Worker (§2.4) is a later piece.
import { readFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { __unstable__loadDesignSystem, compile as twCompile } from "tailwindcss"
import { type ClassChecker, isSafeCandidate } from "./class-name"
import type { ValidateOptions } from "./validate"

// Theme token NAMES (§2.1). Values are defaults; the real ones come from :root at runtime (§2.2).
// Kept in TypeScript because the repository allows no extra .css files (§10).
export const THEME_CSS = `@custom-variant dark (&:where(.dark, .dark *));
@theme {
  --color-base: oklch(0.99 0 0);
  --color-contrast: oklch(0.2 0 0);
  --color-accent-1: oklch(0.55 0.2 260);
  --color-accent-2: oklch(0.65 0.15 200);
  --color-accent-3: oklch(0.75 0.18 80);
  --color-accent-4: oklch(0.6 0.12 30);
  --color-accent-5: oklch(0.7 0.1 140);
  --color-accent-6: oklch(0.5 0.15 320);
  --font-heading: var(--wa-font-heading), ui-serif, serif;
  --font-body: var(--wa-font-body), ui-sans-serif, system-ui;
  --font-mono: var(--wa-font-mono), ui-monospace;
  --radius-wa: 0.5rem;
  --container-content: 42rem;
  --container-wide: 72rem;
}`

// Utilities only: preflight and base styles already ship in the build CSS.
export const DELTA_SOURCE = `@layer theme, utilities;
@import "tailwindcss/theme.css" layer(theme);
@layer utilities {
  @tailwind utilities;
}
${THEME_CSS}`

type LoadStylesheet = (
  id: string,
  base: string,
) => Promise<{ path: string; base: string; content: string }>

const sheets = new Map<string, string>()

/** Node/Bun loader reading Tailwind's stylesheets from the installed package. */
export const nodeLoadStylesheet: LoadStylesheet = async (id, base) => {
  const path = createRequire(import.meta.url).resolve(id)
  let content = sheets.get(path)
  if (content === undefined) {
    content = await readFile(path, "utf8")
    sheets.set(path, content)
  }
  return { path, base, content }
}

export interface DeltaOptions extends ValidateOptions {
  /** Stylesheet loader; Workers and the browser pass one that serves bundled text. */
  loadStylesheet?: LoadStylesheet
}

export interface DeltaResult {
  /** First 12 hex chars of SHA-256 over the sorted candidate list: the cache and file key. */
  hash: string
  css: string
  /** Candidates rejected by the safety check before reaching Tailwind. */
  rejected: string[]
}

const CACHE_LIMIT = 64
const cache = new Map<string, DeltaResult>()

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("")
}

/** Compiles the CSS for `candidates`. Unsafe candidates never reach Tailwind. */
export async function compile(
  candidates: Iterable<string>,
  options: DeltaOptions = {},
): Promise<DeltaResult> {
  const unique = [...new Set(candidates)].sort()
  const safe = unique.filter((c) => isSafeCandidate(c, options))
  const rejected = unique.filter((c) => !safe.includes(c))
  const hash = (await sha256Hex(safe.join("\n"))).slice(0, 12)
  const hit = cache.get(hash)
  if (hit) return { ...hit, rejected }
  // Tailwind's build() accumulates candidates across calls, so each delta gets its own compiler;
  // the parsed stylesheet text is cached by the loader.
  const compiler = await twCompile(DELTA_SOURCE, {
    base: "/",
    loadStylesheet: options.loadStylesheet ?? nodeLoadStylesheet,
  })
  const result = { hash, css: compiler.build(safe), rejected }
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value ?? "")
  cache.set(hash, result)
  return result
}

let checker: Promise<ClassChecker> | undefined

/** Tailwind design system for validateClassName(); loaded once per process. */
export function loadClassChecker(options: DeltaOptions = {}): Promise<ClassChecker> {
  checker ??= __unstable__loadDesignSystem(DELTA_SOURCE, {
    base: "/",
    loadStylesheet: options.loadStylesheet ?? nodeLoadStylesheet,
  })
  return checker
}

/** Drops the result cache (tests, deploys with a new theme). */
export function clearDeltaCache(): void {
  cache.clear()
}
