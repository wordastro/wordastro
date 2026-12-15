// On-page search analysis (docs/11 seo §3): focus keyphrase checks, content length, links,
// image alt text and a language-agnostic readability estimate. Pure functions so the editor,
// the API and MCP all report the same result.
import { msg } from "../msg.ts"

export type SeoCheckStatus = "good" | "ok" | "bad"

export interface SeoCheck {
  id: string
  label: string
  status: SeoCheckStatus
}

export interface SeoAnalysis {
  /** 0-100; null while no focus keyphrase is set. */
  score: number | null
  readability: number
  wordCount: number
  checks: SeoCheck[]
}

export interface SeoAnalysisInput {
  title?: string | null
  description?: string | null
  keyphrase?: string | null
  body?: string | null
  slug?: string | null
}

interface ParsedBody {
  plain: string
  headings: string[]
  images: string[]
  links: number
  words: string[]
}

const normalize = (value: string) =>
  value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()

/** Turn Markdown into plain text plus the figures the checks need. */
export function parseMarkdownBody(body: string | null | undefined): ParsedBody {
  const source = (body ?? "").replace(/\r\n?/g, "\n")
  const headings: string[] = []
  for (const match of source.matchAll(/^(#{1,6})\s+(.+)$/gm)) headings.push(match[2] ?? "")
  const images: string[] = []
  const withoutImages = source.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_, alt: string) => {
    images.push(alt)
    return " "
  })
  let links = 0
  const withoutLinks = withoutImages.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label: string) => {
    links += 1
    return label
  })
  const plain = withoutLinks
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`]*`/g, " ")
    .replace(/^>\s?/gm, "")
    .replace(/^[-*+]\s+/gm, "")
    .replace(/^\d+[.)]\s+/gm, "")
    .replace(/[*_~]{1,3}/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/[#|]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
  return {
    plain,
    headings,
    images,
    links,
    words: plain ? plain.split(" ").filter(Boolean) : [],
  }
}

function occurrences(text: string, phrase: string): number {
  if (!phrase) return 0
  let count = 0
  let index = text.indexOf(phrase)
  while (index !== -1) {
    count += 1
    index = text.indexOf(phrase, index + phrase.length)
  }
  return count
}

function sentences(words: string[]): number {
  return Math.max(
    1,
    words
      .join(" ")
      .split(/[.!?]+/)
      .filter((part) => part.trim()).length,
  )
}

/** Flesch reading ease is English-only; other locales fall back to sentence length. */
function readabilityOf(plain: string, words: string[]): number {
  if (words.length < 20) return 60
  const sentenceCount = sentences(words)
  const averageSentence = words.length / sentenceCount
  const sentenceScore = averageSentence <= 20 ? 100 : averageSentence <= 25 ? 60 : 25
  const longWordRatio =
    words.filter((word) => word.replace(/[^\p{L}]/gu, "").length > 12).length / words.length
  const wordScore = longWordRatio <= 0.1 ? 100 : longWordRatio <= 0.2 ? 60 : 25
  return Math.round(sentenceScore * 0.7 + wordScore * 0.3)
}

const statusOf = (value: number, good: number, ok: number): SeoCheckStatus =>
  value >= good ? "good" : value >= ok ? "ok" : "bad"
const points: Record<SeoCheckStatus, number> = { good: 1, ok: 0.6, bad: 0 }

/** Analyzes an entry body against a focus keyphrase (docs/11 seo §3). */
export function analyzeSeo(input: SeoAnalysisInput): SeoAnalysis {
  const body = parseMarkdownBody(input.body)
  const keyphrase = normalize(input.keyphrase ?? "")
  const title = normalize(input.title ?? "")
  const description = normalize(input.description ?? "")
  const headings = body.headings.map(normalize)
  const intro = normalize(body.words.slice(0, 150).join(" "))
  const slug = normalize(input.slug ?? "").replace(/-/g, " ")
  const words = body.words.length
  const readability = readabilityOf(body.plain, body.words)
  const checks: SeoCheck[] = []
  const scored: { status: SeoCheckStatus; weight: number }[] = []
  const add = (id: string, label: string, status: SeoCheckStatus, weight: number) => {
    checks.push({ id, label, status })
    scored.push({ status, weight })
  }
  const altStatus: SeoCheckStatus =
    body.images.length === 0 || body.images.every((alt) => alt.trim())
      ? "good"
      : body.images.some((alt) => alt.trim())
        ? "ok"
        : "bad"
  const linkStatus: SeoCheckStatus =
    body.links >= 2 ? "good" : body.links === 1 || words < 150 ? "ok" : "bad"

  if (keyphrase) {
    const hits = occurrences(normalize(body.plain), keyphrase)
    const density = words > 0 ? hits / words : 0
    const densityStatus: SeoCheckStatus =
      density === 0
        ? "bad"
        : density >= 0.005 && density <= 0.025
          ? "good"
          : density <= 0.04
            ? "ok"
            : "bad"
    add(
      "keyphrase-title",
      msg("Focus keyphrase in the SEO title"),
      title.includes(keyphrase) ? "good" : "bad",
      2,
    )
    add(
      "keyphrase-description",
      msg("Focus keyphrase in the meta description"),
      description.includes(keyphrase) ? "good" : "bad",
      2,
    )
    add(
      "keyphrase-intro",
      msg("Focus keyphrase in the introduction"),
      intro.includes(keyphrase) ? "good" : "bad",
      1.5,
    )
    add(
      "keyphrase-subheading",
      msg("Focus keyphrase in a subheading"),
      headings.some((heading) => heading.includes(keyphrase)) ? "good" : "bad",
      1.5,
    )
    add(
      "keyphrase-url",
      msg("Focus keyphrase in the URL"),
      slug.includes(keyphrase) ? "good" : "bad",
      1,
    )
    add("keyphrase-density", msg("Keyphrase density"), densityStatus, 2)
  }

  add("content-length", msg("Text length"), statusOf(words, 300, 150), 1.5)
  add("links", msg("Links"), linkStatus, 1)
  add("image-alt", msg("Image alt text"), altStatus, 1)
  add("readability", msg("Readability"), statusOf(readability, 70, 50), 1)

  const weighted = scored.reduce((total, check) => total + points[check.status] * check.weight, 0)
  const maximum = scored.reduce((total, check) => total + check.weight, 0)
  return {
    score: keyphrase && maximum > 0 ? Math.round((weighted / maximum) * 100) : null,
    readability,
    wordCount: words,
    checks,
  }
}
