// Labels kept as data (block titles, categories, attribute names); `msg` marks them for extraction.
import type { BlockCategory } from "@wa/blocks"
import { msg } from "@wa/i18n"

export const CATEGORIES: { id: BlockCategory; label: string }[] = [
  { id: "text", label: msg("Text") },
  { id: "media", label: msg("Media") },
  { id: "design", label: msg("Design") },
  { id: "widgets", label: msg("Widgets") },
  { id: "theme", label: msg("Theme") },
  { id: "embeds", label: msg("Embeds") },
]

/** Core block titles, so `t(definition.title)` finds them in the catalog. */
export const BLOCK_TITLES = [
  msg("Paragraph"),
  msg("Heading"),
  msg("List"),
  msg("List item"),
  msg("Quote"),
  msg("Image"),
  msg("Group"),
  msg("Custom HTML"),
  msg("Missing block"),
]

export const ATTR_LABELS: Record<string, string> = {
  level: msg("Level"),
  textAlign: msg("Text alignment"),
  anchor: msg("HTML anchor"),
  ordered: msg("Ordered list"),
  start: msg("Start value"),
  reversed: msg("Reverse order"),
  type: msg("List style"),
  tagName: msg("HTML element"),
  dropCap: msg("Drop cap"),
  direction: msg("Text direction"),
  title: msg("Title attribute"),
  width: msg("Width"),
  height: msg("Height"),
  aspectRatio: msg("Aspect ratio"),
  scale: msg("Scale"),
  sizeSlug: msg("Size"),
  href: msg("Link"),
  linkDestination: msg("Link to"),
  rel: msg("Link rel"),
  lightbox: msg("Expand on click"),
  mediaId: msg("Media ID"),
}
