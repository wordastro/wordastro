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
