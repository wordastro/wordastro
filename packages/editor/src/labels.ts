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
  msg("Navigation"),
  msg("List"),
  msg("List item"),
  msg("Quote"),
  msg("Image"),
  msg("Group"),
  msg("Cover"),
  msg("Custom HTML"),
  msg("Missing block"),
]

/** Core block descriptions (`t(definition.description)`). */
export const BLOCK_DESCRIPTIONS = [
  msg("Start with the basic building block of all narrative."),
  msg(
    "Introduce new sections and organize content to help visitors (and search engines) understand the structure of your content.",
  ),
  msg("A collection of links to navigate the site."),
  msg("An organized collection of items displayed in a specific order."),
  msg("An individual item within a list."),
  msg("Give quoted text visual emphasis."),
  msg("Insert an image to make a visual statement."),
  msg("Gather blocks in a layout container."),
  msg("Add an image with a text overlay."),
  msg("Add custom HTML code and preview it as you edit."),
  msg("This block is not available on this site."),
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
  menuRef: msg("Menu"),
  overlayMenu: msg("Overlay menu"),
  openSubmenusOnClick: msg("Open submenus on click"),
  showSubmenuIcon: msg("Show submenu icon"),
  orientation: msg("Orientation"),
  justify: msg("Justify"),
  hasIcon: msg("Show icon"),
  icon: msg("Icon"),
}
