// Section templates for the assistant's "Add new section" flow: real block trees inserted
// before/after the section holding the selected block, or at the top/end of the page.
import { type BlockNode, newKey } from "@wa/blocks"
import { msg } from "@wa/i18n"

export type SectionTemplateId = "text" | "columns" | "callout"
export type SectionPlacement = "before" | "after" | "top" | "end"

export interface SectionTemplate {
  id: SectionTemplateId
  name: string
  description: string
}

export const SECTION_TEMPLATES: SectionTemplate[] = [
  {
    id: "text",
    name: msg("Text section"),
    description: msg("A heading and a paragraph in a padded section."),
  },
  {
    id: "columns",
    name: msg("Two columns"),
    description: msg("Two side-by-side text columns on tablet and desktop."),
  },
  {
    id: "callout",
    name: msg("Callout"),
    description: msg("A short heading and supporting paragraph."),
  },
]

export interface SectionAnchor {
  /** Top-level block key the new section goes before/after. */
  key: string
  /** Human label shown in the picker and chat confirmation, e.g. "Services". */
  label: string
}

const text = (value: string) => ({ spans: [{ text: value }] })

function block(
  type: string,
  attrs: Record<string, unknown>,
  className: string,
  children?: BlockNode[],
): BlockNode {
  return {
    _type: type,
    _key: newKey(),
    _version: 1,
    attrs,
    className,
    ...(children ? { children } : {}),
  }
}

const heading = (value: string, level = 2) =>
  block(
    "core/heading",
    { level, text: text(value) },
    level === 2
      ? "font-serif text-[28px] font-bold sm:text-[32px] md:text-[36px]"
      : "font-serif text-[22px] font-bold sm:text-[24px]",
  )
const paragraph = (value: string) =>
  block(
    "core/paragraph",
    { text: text(value) },
    "font-serif text-[16px] leading-[1.55] sm:text-[17px] md:text-[18px]",
  )
const group = (className: string, children: BlockNode[]) =>
  block("core/group", { tagName: "div" }, className, children)

export function createSection(id: SectionTemplateId): BlockNode[] {
  if (id === "columns") {
    return [
      group("grid grid-cols-1 gap-6 px-4 py-10 sm:grid-cols-2 sm:gap-8 sm:px-6 md:px-[10px]", [
        group("flex flex-col gap-3", [
          heading("Column one", 3),
          paragraph("Tell visitors what this column is about."),
        ]),
        group("flex flex-col gap-3", [
          heading("Column two", 3),
          paragraph("Add the second column's details here."),
        ]),
      ]),
    ]
  }
  if (id === "callout") {
    return [
      group("flex flex-col gap-3 border border-current px-5 py-8 sm:px-8", [
        heading("Ready for the next step?"),
        paragraph("Add a short supporting sentence and invite visitors to get in touch."),
      ]),
    ]
  }
  return [
    group("flex flex-col gap-4 px-4 py-10 sm:px-6 md:px-[10px]", [
      heading("New section"),
      paragraph("Click the heading or this paragraph to edit its text on the canvas."),
    ]),
  ]
}

function contains(node: BlockNode, key: string): boolean {
  return node._key === key || Boolean(node.children?.some((child) => contains(child, key)))
}

function firstText(node: BlockNode): string {
  const rich = node.attrs.text as { spans?: { text?: string }[] } | undefined
  const own = rich?.spans
    ?.map((span) => span.text ?? "")
    .join(" ")
    .replace(/\s+/g, " ")
    .trim()
  if (own) return own
  for (const child of node.children ?? []) {
    const found = firstText(child)
    if (found) return found
  }
  return ""
}

/** The top-level section holding `selectedKey`, labelled by its first text. */
export function sectionAnchor(
  blocks: readonly BlockNode[],
  selectedKey: string | null | undefined,
): SectionAnchor | null {
  if (!selectedKey) return null
  const top = blocks.find((node) => contains(node, selectedKey))
  if (!top) return null
  const found = firstText(top) || "section"
  const label = found.length > 48 ? `${found.slice(0, 45)}...` : found
  return { key: top._key, label }
}

export function insertSection(
  blocks: readonly BlockNode[],
  template: SectionTemplateId,
  targetKey: string | null,
  placement: SectionPlacement,
): { blocks: BlockNode[]; insertedKey: string | null } {
  const added = createSection(template)
  let index = blocks.length
  if (placement === "top") index = 0
  else if (placement === "before" || placement === "after") {
    const target = blocks.findIndex((node) => node._key === targetKey)
    if (target >= 0) index = placement === "before" ? target : target + 1
  }
  const next = [...blocks.slice(0, index), ...added, ...blocks.slice(index)]
  return { blocks: next, insertedKey: added[0]?._key ?? null }
}
