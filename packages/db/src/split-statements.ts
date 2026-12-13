// drizzle-kit writes the marker on its own line or right after a `;`.
const BREAKPOINT = /(?<=^|;)[ \t]*-->[ \t]*statement-breakpoint[ \t]*$/gm
const TRIGGER_START = /^CREATE\s+(TEMP\s+|TEMPORARY\s+)?TRIGGER\b/i

/**
 * Splits a migration file into single statements. drizzle-kit's
 * `--> statement-breakpoint` markers are hard boundaries; inside each chunk
 * (and in hand-written files) a quote-aware scanner splits at `;`, strips
 * comments outside quotes and keeps `CREATE TRIGGER ... BEGIN ...; END` whole.
 */
export function splitStatements(input: string): string[] {
  return input.split(BREAKPOINT).flatMap(scanChunk)
}

function scanChunk(input: string): string[] {
  const statements: string[] = []
  let current = ""
  // BEGIN/CASE open a block and END closes it; only used to gate splits inside triggers.
  let depth = 0

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index] ?? ""
    const next = input[index + 1] ?? ""
    if (char === "'" || char === '"' || char === "`") {
      const end = closingQuote(input, index, char)
      current += input.slice(index, end + 1)
      index = end
      continue
    }
    if (char === "-" && next === "-") {
      const end = input.indexOf("\n", index)
      index = end === -1 ? input.length : end - 1
      continue
    }
    if (char === "/" && next === "*") {
      const end = input.indexOf("*/", index + 2)
      index = end === -1 ? input.length : end + 1
      current += " "
      continue
    }
    if (/[A-Za-z_]/.test(char) && !/[A-Za-z0-9_$]/.test(input[index - 1] ?? "")) {
      const word = /^[A-Za-z0-9_$]+/.exec(input.slice(index))?.[0] ?? char
      const upper = word.toUpperCase()
      if (upper === "BEGIN" || upper === "CASE") depth += 1
      else if (upper === "END") depth -= 1
      current += word
      index += word.length - 1
      continue
    }
    if (char === ";" && (depth <= 0 || !TRIGGER_START.test(current.trimStart()))) {
      pushStatement(statements, current)
      current = ""
      depth = 0
      continue
    }
    current += char
  }
  pushStatement(statements, current)
  return statements
}

/** Index of the quote that closes the one at `start`; doubled quotes are escapes. */
function closingQuote(input: string, start: number, quote: string): number {
  let index = start + 1
  while (index < input.length) {
    if (input[index] === quote) {
      if (input[index + 1] !== quote) return index
      index += 1
    }
    index += 1
  }
  return input.length - 1
}

function pushStatement(target: string[], raw: string): void {
  const text = raw.trim()
  if (text.length > 0) target.push(text)
}
