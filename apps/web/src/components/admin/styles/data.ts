// Shared data for Appearance → Styles components (client islands + Astro panels).
import { msg } from "@wa/i18n"

export const FIELD =
  "h-9 w-full rounded-xs border border-input bg-card px-2 text-admin text-wa-control outline-none placeholder:text-muted-foreground focus-visible:border-primary focus-visible:shadow-wa-focus"
export const ROW =
  "flex h-12 w-full items-center gap-3 rounded-xs px-2 text-start text-admin-lg text-wa-control hover:bg-background focus-visible:shadow-wa-focus"

export const COLORS = [
  { key: "surface", label: msg("Surface"), hint: msg("Page background") },
  { key: "contrast", label: msg("Contrast"), hint: msg("Body text") },
  { key: "primary", label: msg("Primary"), hint: msg("Links and buttons") },
  { key: "background", label: msg("Background"), hint: msg("Interface background") },
  { key: "foreground", label: msg("Foreground"), hint: msg("Interface text") },
  { key: "card", label: msg("Card"), hint: msg("Cards and popovers") },
  { key: "muted", label: msg("Muted"), hint: msg("Secondary surfaces") },
  { key: "border", label: msg("Border"), hint: msg("Lines and dividers") },
  { key: "accent1", label: msg("Accent 1"), hint: "" },
  { key: "accent2", label: msg("Accent 2"), hint: "" },
  { key: "accent3", label: msg("Accent 3"), hint: "" },
  { key: "accent4", label: msg("Accent 4"), hint: "" },
  { key: "accent5", label: msg("Accent 5"), hint: "" },
  { key: "accent6", label: msg("Accent 6"), hint: "" },
] as const

export const COLOR_VARIABLES: Record<string, string> = {
  surface: "--color-surface",
  contrast: "--color-contrast",
  primary: "--primary",
  background: "--background",
  foreground: "--foreground",
  card: "--card",
  muted: "--muted",
  border: "--border",
  accent1: "--color-accent-1",
  accent2: "--color-accent-2",
  accent3: "--color-accent-3",
  accent4: "--color-accent-4",
  accent5: "--color-accent-5",
  accent6: "--color-accent-6",
}

export const TYPE = [
  { key: "fontHeading", label: msg("Heading font"), hint: msg("CSS font-family list") },
  { key: "fontBody", label: msg("Body font"), hint: msg("CSS font-family list") },
] as const

export const BACKGROUND = [
  { key: "surface", label: msg("Site background"), hint: msg("Used behind page content") },
  { key: "background", label: msg("Interface background"), hint: msg("Used behind panels") },
] as const

export const GRADIENT_PRESETS = [
  "linear-gradient(135deg, var(--primary), var(--background))",
  "linear-gradient(180deg, var(--color-surface), var(--color-accent-3))",
  "radial-gradient(circle at top, var(--color-accent-5), var(--background))",
] as const

export const LAYOUT = [
  {
    key: "contentWidth",
    label: msg("Content width"),
    hint: msg("Maximum width of the main content area."),
  },
  {
    key: "wideWidth",
    label: msg("Wide width"),
    hint: msg("Width for wide and full-width blocks."),
  },
  {
    key: "radius",
    label: msg("Corner radius"),
    hint: msg("Rounded corners for cards and controls."),
  },
  { key: "blockSpacing", label: msg("Block spacing"), hint: msg("Vertical space between blocks.") },
] as const

export const SECTION_KEYS: Record<string, readonly string[]> = {
  colors: COLORS.map((field) => field.key),
  typography: TYPE.map((field) => field.key),
  background: [...BACKGROUND.map((field) => field.key), "backgroundImage", "backgroundGradient"],
  layout: LAYOUT.map((field) => field.key),
}

export const SECTIONS = [
  { id: "styles", label: msg("Styles") },
  { id: "browse", label: msg("Browse styles") },
  { id: "typography", label: msg("Typography") },
  { id: "colors", label: msg("Colors") },
  { id: "background", label: msg("Background") },
  { id: "shadows", label: msg("Shadows") },
  { id: "layout", label: msg("Layout") },
  { id: "blocks", label: msg("Blocks") },
] as const

export const SECTION_DESCRIPTIONS: Record<string, string> = {
  browse: msg("Browse style variations supplied by your theme."),
  typography: msg("Available fonts, typographic styles, and the application of those styles."),
  colors: msg("Palette colors and the application of those colors on site elements."),
  background: msg("Set styles for the site's background."),
  shadows: msg("Manage and create shadow styles for use across the site."),
  layout: msg("Configure the width and alignment of content."),
  blocks: msg("Customize the appearance of specific blocks for the whole site."),
}

export const TYPESETS = [
  { id: "default", heading: "", body: "", className: "font-sans" },
  { id: "literata", heading: "Georgia, serif", body: "Georgia, serif", className: "font-serif" },
  {
    id: "fira",
    heading: "ui-monospace, monospace",
    body: "ui-monospace, monospace",
    className: "font-mono",
  },
  {
    id: "platypi",
    heading: "Palatino, serif",
    body: "ui-sans-serif, system-ui, sans-serif",
    className: "font-serif",
  },
  {
    id: "roboto",
    heading: "ui-sans-serif, system-ui, sans-serif",
    body: "Georgia, serif",
    className: "font-sans",
  },
  {
    id: "ysabeau",
    heading: "Georgia, serif",
    body: "ui-sans-serif, system-ui, sans-serif",
    className: "font-serif italic",
  },
  {
    id: "serif-bold",
    heading: "Palatino, serif",
    body: "Georgia, serif",
    className: "font-serif font-bold",
  },
  {
    id: "literata-mono",
    heading: "Georgia, serif",
    body: "ui-monospace, monospace",
    className: "font-serif",
  },
] as const

export const ELEMENT_ROWS = [
  { id: "link", label: "Link", className: "font-sans underline", color: "primary" },
  { id: "captions", label: "Captions", className: "font-sans", color: "muted" },
  { id: "button", label: "Button", className: "font-sans", color: "primary" },
  { id: "heading", label: "Heading", className: "font-serif", color: "foreground" },
] as const

export const TYPOGRAPHY_ELEMENTS = [
  {
    id: "text",
    label: msg("Text"),
    key: "element/text",
    description: msg("Manage the fonts used on the site."),
    previewVariant: "text" as const,
  },
  {
    id: "links",
    label: msg("Links"),
    key: "element/links",
    description: msg("Manage the fonts and typography used on links."),
    previewVariant: "links" as const,
  },
  {
    id: "headings",
    label: msg("Headings"),
    key: "element/headings",
    description: msg("Manage the fonts and typography used on headings."),
    previewVariant: "headings" as const,
  },
  {
    id: "captions",
    label: msg("Captions"),
    key: "element/captions",
    description: msg("Manage the fonts and typography used on captions."),
    previewVariant: "captions" as const,
  },
  {
    id: "buttons",
    label: msg("Buttons"),
    key: "element/buttons",
    description: msg("Manage the fonts and typography used on buttons."),
    previewVariant: "buttons" as const,
  },
] as const

export const VARIATION_LABELS: Record<string, string> = {
  default: msg("Default"),
  warm: msg("Warm"),
  cool: msg("Cool"),
  forest: msg("Forest"),
  midnight: msg("Midnight"),
  sand: msg("Sand"),
  berry: msg("Berry"),
  slate: msg("Slate"),
}

export const BLOCKS = [
  { label: msg("Paragraph"), type: "core/paragraph" },
  { label: msg("Image"), type: "core/image" },
  { label: msg("Heading"), type: "core/heading" },
  { label: msg("Gallery"), type: "core/gallery" },
  { label: msg("List"), type: "core/list" },
  { label: msg("List Item"), type: "core/list-item" },
  { label: msg("Quote"), type: "core/quote" },
  { label: msg("Accordion"), type: "core/accordion" },
  { label: msg("Accordion Item"), type: "core/accordion-item" },
  { label: msg("Accordion Heading"), type: "core/accordion-heading" },
  { label: msg("Accordion Panel"), type: "core/accordion-panel" },
  { label: msg("Archives"), type: "core/archives" },
  { label: msg("Audio"), type: "core/audio" },
  { label: msg("Button"), type: "core/button" },
  { label: msg("Buttons"), type: "core/buttons" },
  { label: msg("Calendar"), type: "core/calendar" },
  { label: msg("Columns"), type: "core/columns" },
  { label: msg("Cover"), type: "core/cover" },
  { label: msg("Navigation"), type: "core/navigation" },
  { label: msg("Query Loop"), type: "core/query" },
] as const
