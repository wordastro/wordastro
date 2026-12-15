// Entry Markdown export (docs/21 §9.1): frontmatter + body built from the entry row, its custom
// field values and collection field definitions; block entries convert with `toMarkdown`.
import { createCoreRegistry, formatFrontMatter, toMarkdown } from "@wa/blocks"
import { loadCollection } from "./collections.ts"
import { notFound, requireCan, type ServiceContext } from "./context.ts"
import { canRead, loadEntry } from "./entry-access.ts"

export async function exportEntryMarkdown(
  ctx: ServiceContext,
  id: string,
): Promise<{ filename: string; markdown: string }> {
  requireCan(ctx, "content:read")
  const entry = await loadEntry(ctx, id)
  if (!canRead(ctx, entry)) throw notFound("Entry")
  const collection = await loadCollection(ctx, entry.collection)
  let body = ""
  if (
    (entry.contentFormat === "markdown" || entry.contentFormat === "mdx") &&
    typeof entry.content === "string"
  ) {
    body = entry.content
  } else if (Array.isArray(entry.content)) {
    try {
      const registry = createCoreRegistry()
      body = toMarkdown(entry.content as never, registry)
    } catch (error) {
      console.error("Markdown export conversion failed", error)
      body = ""
    }
  } else if (typeof entry.content === "string") {
    body = entry.content
  }
  const fields = (collection?.fields ?? []).map((field) => ({
    slug: field.slug,
    type: field.type,
  }))
  const markdown = formatFrontMatter(
    entry.title ?? "",
    entry.excerpt ?? "",
    (entry.data ?? {}) as Record<string, unknown>,
    fields,
    body,
  )
  const extension = entry.contentFormat === "mdx" ? "mdx" : "md"
  return { filename: `${entry.slug}.${extension}`, markdown }
}
