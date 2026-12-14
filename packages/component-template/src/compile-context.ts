// Shared compiler state: collected errors with line and column, imports, slots and assets.
import type { Asset } from "./schema.ts"

// biome-ignore lint/suspicious/noExplicitAny: the compiler returns untyped ESTree JSON
export type AstNode = Record<string, any>

export interface CompileError {
  line: number
  column: number
  message: string
}

export interface ComponentImport {
  name: string
  specifier: string
  svelte: boolean
}

export class CompileContext {
  readonly errors: CompileError[] = []
  readonly imports = new Map<string, ComponentImport>()
  readonly slots = new Set<string>()
  readonly assets: Asset[] = []
  private readonly lineStarts: number[] = [0]

  readonly source: string

  constructor(source: string) {
    this.source = source
    for (let i = 0; i < source.length; i++) if (source[i] === "\n") this.lineStarts.push(i + 1)
  }

  /** Records an error at a node (or offset); compilation goes on so all errors are reported. */
  fail(at: AstNode | number | undefined, message: string): void {
    const offset = typeof at === "number" ? at : (at?.start ?? 0)
    let line = 0
    while (line + 1 < this.lineStarts.length && (this.lineStarts[line + 1] ?? 0) <= offset) line++
    this.errors.push({ line: line + 1, column: offset - (this.lineStarts[line] ?? 0) + 1, message })
  }
}

/** Catalog name for an imported component file: `.../theme/Card.astro` → `theme/Card`. */
export function catalogName(specifier: string): string | undefined {
  const parts = specifier.replace(/\.(astro|svelte)$/, "").split("/")
  const base = parts.at(-1) ?? ""
  if (!/^[A-Za-z][\w-]*$/.test(base)) return undefined
  const dir = parts.at(-2)
  // shortcut: a sibling file (`./Badge.astro`) is a site component; other folders map by name.
  return `${dir === "core" || dir === "theme" ? dir : "site"}/${base}`
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
}

/**
 * Static attribute text is HTML source; decode it so the renderer can escape it once.
 * shortcut: only numeric and the common named entities; others stay literal text.
 */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body: string) => {
    if (body[0] !== "#") return ENTITIES[body.toLowerCase()] ?? whole
    const code =
      body[1] === "x" || body[1] === "X"
        ? Number.parseInt(body.slice(2), 16)
        : Number(body.slice(1))
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole
  })
}
