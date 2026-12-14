// Allow-list HTML sanitiser for `core/html` (docs/07 §5.8). Every tag is rebuilt from scratch:
// unknown tags are dropped, text is escaped, attributes are filtered and re-escaped.
// shortcut: regex tokenizer instead of a full HTML parser (no sanitiser dependency is installed);
// swap for `sanitize-html` (docs/07 §5.4) when it is added, and keep these tests.
import { escapeHtml, isSafeHref } from "../rich-text.ts"

const GLOBAL_ATTRS = ["title", "lang", "dir"]
const TAGS: Record<string, string[]> = {
  a: ["href", "target", "rel"],
  img: ["src", "alt", "width", "height", "loading"],
  ol: ["start", "reversed", "type"],
  th: ["colspan", "rowspan", "scope"],
  td: ["colspan", "rowspan"],
  details: ["open"],
  ...Object.fromEntries(
    (
      "p br hr h1 h2 h3 h4 h5 h6 strong b em i u s del ins sub sup small mark code kbd pre " +
      "blockquote q cite abbr ul li dl dt dd figure figcaption table caption thead tbody tfoot tr " +
      "span div summary"
    )
      .split(" ")
      .map((tag) => [tag, []]),
  ),
}
const VOID = new Set(["br", "hr", "img"])
/** Dropped together with everything inside them. */
const RAW =
  /<(script|style|textarea|title|iframe|object|embed|noscript|template|svg|math)\b[\s\S]*?(<\/\1\s*>|$)/gi
const TOKEN =
  /<!--[\s\S]*?(?:-->|$)|<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:\s+[^\s"'<>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*\/?>/g
const ATTR = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g
const ENTITY = /&(#\d{1,7}|#x[0-9a-f]{1,6}|[a-z][a-z0-9]{1,31});/gi

function text(chunk: string): string {
  // Keep well-formed entities (harmless in text); escape everything else.
  return chunk
    .split(ENTITY)
    .map((part, i) => (i % 2 === 1 ? `&${part};` : escapeHtml(part)))
    .join("")
}

function attributes(tag: string, source: string): string {
  const allowed = [...GLOBAL_ATTRS, ...(TAGS[tag] ?? [])]
  let out = ""
  let blank = false
  for (const match of source.matchAll(ATTR)) {
    const name = (match[1] ?? "").toLowerCase()
    const value = match[2] ?? match[3] ?? match[4] ?? ""
    if (!allowed.includes(name)) continue
    if ((name === "href" || name === "src") && !isSafeHref(value)) continue
    if (name === "src" && /^\s*(mailto|tel):/i.test(value)) continue
    if (name === "target") {
      if (value !== "_blank") continue
      blank = true
    }
    if (name === "rel") continue // rebuilt below
    out += ` ${name}="${escapeHtml(value)}"`
  }
  if (tag === "a" && blank) out += ' rel="noopener noreferrer"'
  return out
}

export function sanitizeHtml(html: string): string {
  const source = html.replace(RAW, "")
  const open: string[] = []
  let out = ""
  let last = 0
  for (const match of source.matchAll(TOKEN)) {
    out += text(source.slice(last, match.index))
    last = match.index + match[0].length
    const tag = match[2]?.toLowerCase()
    if (!tag || !(tag in TAGS)) continue
    if (match[1]) {
      const at = open.lastIndexOf(tag)
      if (at === -1) continue
      // Close anything left open inside it, so the output stays balanced.
      while (open.length > at) out += `</${open.pop()}>`
    } else {
      out += `<${tag}${attributes(tag, match[3] ?? "")}>`
      if (!VOID.has(tag)) open.push(tag)
    }
  }
  out += text(source.slice(last))
  while (open.length > 0) out += `</${open.pop()}>`
  return out
}
