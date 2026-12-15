// Redirect import (docs/11 seo §9): CSV rows and JSON arrays from redirect plugins. Parsing is
// pure; validation and duplicates are handled by `createRedirect` in the service.
import type { RedirectCode, RedirectMatch } from "./redirect-match.ts"

export interface RedirectImportItem {
  source: string
  target?: string
  code?: RedirectCode
  match?: RedirectMatch
  category?: string
}

const MAX_ROWS = 5000
export const REDIRECT_IMPORT_MAX_BYTES = 2 * 1024 * 1024

function splitCsvLine(line: string): string[] {
  const out: string[] = []
  let cell = ""
  let quoted = false
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index]
    if (char === '"') {
      if (quoted && line[index + 1] === '"') {
        cell += '"'
        index += 1
      } else {
        quoted = !quoted
      }
    } else if (char === "," && !quoted) {
      out.push(cell.trim())
      cell = ""
    } else {
      cell += char
    }
  }
  out.push(cell.trim())
  return out
}

const MATCHES = new Set(["exact", "contains", "startsWith", "endsWith", "regex"])

function item(value: Record<string, unknown>): RedirectImportItem | null {
  const source = String(value.source ?? value.from ?? value.old_url ?? "").trim()
  if (!source) return null
  const rawCode = Number(value.code ?? value.action_code ?? value.status ?? 301)
  const code = ([301, 302, 307, 410, 451].includes(rawCode) ? rawCode : 301) as RedirectCode
  const target = String(value.target ?? value.to ?? value.new_url ?? "").trim()
  const regex = value.regex === true || value.regex === 1 || value.regex === "1"
  const rawMatch = String(value.match ?? value.match_type ?? "").trim()
  const match = (regex ? "regex" : MATCHES.has(rawMatch) ? rawMatch : "exact") as RedirectMatch
  const category = String(value.category ?? "")
    .trim()
    .slice(0, 100)
  return {
    source: source.slice(0, 2048),
    ...(target ? { target: target.slice(0, 2048) } : {}),
    code,
    match,
    ...(category ? { category } : {}),
  }
}

/** Parses CSV (`source,target,code[,match]`) or a JSON array of redirect objects. */
export function parseRedirectImport(text: string, format: "csv" | "json"): RedirectImportItem[] {
  if (format === "json") {
    let raw: unknown
    try {
      raw = JSON.parse(text)
    } catch {
      throw new Error("The JSON file is not valid.")
    }
    const list = Array.isArray(raw)
      ? raw
      : raw && typeof raw === "object" && Array.isArray((raw as { redirects?: unknown }).redirects)
        ? (raw as { redirects: unknown[] }).redirects
        : []
    return list
      .slice(0, MAX_ROWS)
      .flatMap((value) =>
        value && typeof value === "object"
          ? [item(value as Record<string, unknown>)].filter(
              (entry): entry is RedirectImportItem => entry !== null,
            )
          : [],
      )
  }
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"))
  const out: RedirectImportItem[] = []
  for (const [index, line] of lines.entries()) {
    const cells = splitCsvLine(line)
    if (index === 0 && /^source$/i.test(cells[0] ?? "")) continue
    const source = cells[0] ?? ""
    if (!source) continue
    const raw: Record<string, unknown> = {
      source,
      target: cells[1] ?? "",
      code: cells[2] ?? 301,
      match: cells[3] ?? "exact",
    }
    const parsed = item(raw)
    if (parsed) out.push(parsed)
    if (out.length >= MAX_ROWS) break
  }
  return out
}
