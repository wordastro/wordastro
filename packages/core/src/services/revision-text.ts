// Plain-text view of stored entry content for revision compare and previews. Markdown is used
// as-is; block trees contribute their span text and nested children.
function blockText(node: unknown): string {
  if (!node || typeof node !== "object") return ""
  const value = node as {
    attrs?: { text?: { spans?: { text?: string }[] }; alt?: string }
    children?: unknown[]
  }
  const own = (value.attrs?.text?.spans ?? []).map((span) => span.text ?? "").join("")
  const alt = value.attrs?.alt ? `[${value.attrs.alt}]` : ""
  const children = (value.children ?? []).map(blockText).filter(Boolean).join("\n")
  return [own, alt, children].filter(Boolean).join("\n")
}

export function contentAsText(content: unknown, format: string): string {
  if (typeof content === "string") return content
  if (Array.isArray(content)) {
    const text = content.map(blockText).filter(Boolean).join("\n\n")
    return text.trim() ? text : JSON.stringify(content, null, 2)
  }
  return content === null || content === undefined ? "" : JSON.stringify(content, null, 2)
}
