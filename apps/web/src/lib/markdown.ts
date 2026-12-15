// DB Markdown entries render through the same Astro Markdown pipeline as `astro.config.mjs`
// (docs/05 §5–6). The live loader and the resolve/query path call this to attach `rendered`.
import type { WaEntryData, WaRendered } from "@wa/content"
import { markdownConfig } from "./markdown-config"

type Renderer = Awaited<ReturnType<typeof markdownConfig.processor.createRenderer>>
let renderer: Promise<Renderer> | undefined

const getRenderer = () =>
  (renderer ??= markdownConfig.processor.createRenderer({
    image: undefined,
    syntaxHighlight: markdownConfig.syntaxHighlight,
    shikiConfig: markdownConfig.shikiConfig,
  }))

/** Renders Markdown body to HTML and headings; `data` backs `:field{name}` values. */
export async function renderMarkdown(
  content: string,
  data: Record<string, unknown> = {},
): Promise<WaRendered> {
  const result = await (await getRenderer()).render(content, { frontmatter: data })
  return { html: result.code, metadata: { headings: result.metadata.headings } }
}

/** `rendered` for a Markdown entry, or undefined for block/other formats. */
export async function renderEntryMarkdown(
  entry: Pick<WaEntryData, "content" | "contentFormat"> & Record<string, unknown>,
): Promise<WaRendered | undefined> {
  if (
    (entry.contentFormat !== "markdown" && entry.contentFormat !== "mdx") ||
    typeof entry.content !== "string"
  ) {
    return undefined
  }
  return renderMarkdown(entry.content, entry)
}
