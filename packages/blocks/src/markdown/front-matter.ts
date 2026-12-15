// Front matter of an imported `.md` file (docs/07 §4.9).
const FRONT_MATTER = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/

/**
 * Splits leading `---` front matter off a Markdown file.
 * shortcut: reads only a one-line `title:` key without a YAML parser; add one when more keys matter.
 */
export function splitFrontMatter(md: string): { title?: string; body: string } {
  const match = FRONT_MATTER.exec(md)
  if (!match) return { body: md }
  const raw = /^title:[ \t]*(.*)$/m.exec(match[1] ?? "")?.[1]?.trim() ?? ""
  const title = raw.replace(/^(["'])(.*)\1$/, "$2")
  return { ...(title ? { title } : {}), body: md.slice(match[0].length) }
}

/** Field definition used when writing frontmatter for custom field values. */
export interface FrontMatterField {
  slug: string
  type: string
}

const FM_BLOCK = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/

function fmScalar(value: unknown): string {
  if (typeof value === "string") return JSON.stringify(value)
  if (typeof value === "number" || typeof value === "boolean") return String(value)
  if (value === null || value === undefined) return '""'
  return JSON.stringify(value)
}

/** Serializes title, excerpt and custom field values into a Markdown document with frontmatter. */
export function formatFrontMatter(
  title: string,
  excerpt: string,
  data: Record<string, unknown>,
  fields: FrontMatterField[],
  body: string,
): string {
  const lines: string[] = []
  if (title) lines.push(`title: ${fmScalar(title)}`)
  if (excerpt) lines.push(`excerpt: ${fmScalar(excerpt)}`)
  for (const field of fields) {
    const value = data[field.slug]
    if (value === undefined || value === null || value === "") continue
    lines.push(`${field.slug}: ${fmScalar(value)}`)
  }
  const header = lines.length > 0 ? `---\n${lines.join("\n")}\n---\n\n` : ""
  return `${header}${body}`
}

function fmParseScalar(raw: string): unknown {
  const value = raw.trim()
  if (value === "") return ""
  if (value.startsWith('"')) {
    try {
      return JSON.parse(value)
    } catch {
      return value.slice(1, -1)
    }
  }
  if (value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1).replaceAll("''", "'")
  }
  if (value === "true") return true
  if (value === "false") return false
  if (value === "null" || value === "~") return null
  if (/^-?\d+(?:\.\d+)?$/.test(value)) return Number(value)
  if (
    (value.startsWith("[") && value.endsWith("]")) ||
    (value.startsWith("{") && value.endsWith("}"))
  ) {
    try {
      return JSON.parse(value)
    } catch {
      return value
    }
  }
  return value
}

export interface ParsedFrontMatter {
  hasFrontMatter: boolean
  data: Record<string, unknown>
  body: string
  error?: string
}

/** Parses a leading `---` frontmatter block; malformed lines report an error and keep the body. */
export function parseFrontMatter(markdown: string): ParsedFrontMatter {
  const match = FM_BLOCK.exec(markdown)
  if (!match) return { hasFrontMatter: false, data: {}, body: markdown }
  const data: Record<string, unknown> = {}
  for (const [index, line] of (match[1] ?? "").split(/\r?\n/).entries()) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith("#")) continue
    const colon = line.indexOf(":")
    if (colon <= 0) {
      return {
        hasFrontMatter: true,
        data,
        body: markdown.slice(match[0].length),
        error: `Line ${index + 1}: expected "key: value"`,
      }
    }
    const key = line.slice(0, colon).trim()
    if (!/^[A-Za-z_][A-Za-z0-9_-]*$/.test(key)) {
      return {
        hasFrontMatter: true,
        data,
        body: markdown.slice(match[0].length),
        error: `Line ${index + 1}: invalid key "${key}"`,
      }
    }
    data[key] = fmParseScalar(line.slice(colon + 1))
  }
  return {
    hasFrontMatter: true,
    data,
    body: markdown.slice(match[0].length).replace(/^\r?\n/, ""),
  }
}
