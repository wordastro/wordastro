// Design chat state and handlers for the editor AI panel: deterministic quick actions plus the
// `/ai/chat` assistant flow with palette and section pickers.
import type { BlockNode } from "@wa/blocks"
import type { WaI18n } from "@wa/i18n"
import {
  type ColorRole,
  type Palette,
  type PaletteColors,
  type PaletteScope,
  suggestPalettes,
} from "../site/palette.ts"
import type { CanvasSelection } from "../site/protocol.ts"
import {
  SECTION_TEMPLATES,
  type SectionAnchor,
  type SectionPlacement,
  type SectionTemplateId,
  sectionAnchor,
} from "../site/sections.ts"
import { chatErrorText, requestChat } from "./chat.ts"
import type { ChatMessage } from "./texts.ts"

export interface PanelMessage extends ChatMessage {
  palettes?: Palette[]
  section?: { anchor: SectionAnchor | null }
}

export interface DesignDeps {
  t: WaI18n["t"]
  selected: CanvasSelection | null
  blocks: BlockNode[]
  context?: string
  locale: string
  palettes: Palette[]
  onpalette?: (colors: PaletteColors, key: string | null) => void
  oncolor?: (color: string, role: ColorRole, key: string | null) => void
  oninsert?: (
    template: SectionTemplateId,
    targetKey: string | null,
    placement: SectionPlacement,
  ) => void
}

export function createDesignChat(getDeps: () => DesignDeps) {
  let chat = $state<PanelMessage[]>([])
  let loading = $state(false)
  let prompt = $state("")

  const same = (text: string, label: string, t: WaI18n["t"]) =>
    text.trim().toLowerCase() === label.toLowerCase() || text.trim() === t(label)
  const isCustomizeColors = (text: string, t: WaI18n["t"]) =>
    /^customize colou?rs?$/i.test(text.trim()) || same(text, "Customize colors", t)
  const isAddSection = (text: string, t: WaI18n["t"]) =>
    /^(add|insert) (a |an )?(new )?section$/i.test(text.trim()) || same(text, "Add new section", t)
  const isWhatElse = (text: string, t: WaI18n["t"]) =>
    /^(what else can you do\??|help)$/i.test(text.trim()) || same(text, "What else can you do?", t)
  const isAddPage = (text: string, t: WaI18n["t"]) =>
    /^add new page$/i.test(text.trim()) || same(text, "Add new page", t)
  const isAddPost = (text: string, t: WaI18n["t"]) =>
    /^add new post$/i.test(text.trim()) || same(text, "Add new post", t)

  function respond(text: string, reply: string) {
    chat = [...chat, { from: "user", text }, { from: "assistant", text: reply }]
  }

  function capabilities(t: WaI18n["t"]): string {
    return [
      t("Here is what this editor can do:"),
      `- ${t("Edit text: click text on the canvas.")}`,
      `- ${t("Text style: Bold, Italic, Link in the block toolbar.")}`,
      `- ${t("Images: Replace, Edit with AI.")}`,
      `- ${t("Blocks: Move up/down, Delete.")}`,
      `- ${t("Add section: choose before/after the selected section.")}`,
      `- ${t("Create a draft page or post from the quick actions.")}`,
      `- ${t("Colors: palette card or custom color picker for the selected block or the whole site.")}`,
      `- ${t("Preview: Desktop/Tablet/Mobile.")}`,
      `- ${t("Undo/Redo, Save and Publish.")}`,
      t("There is no Styles, Layout or Fonts panel yet."),
    ].join("\n")
  }

  function showPalettes(text: string, t: WaI18n["t"], palettes: Palette[]) {
    const options = palettes.length > 0 ? palettes : suggestPalettes([])
    const accent = options[0]?.colors.accent ?? "#e8865e"
    chat = [
      ...chat,
      { from: "user", text },
      {
        from: "assistant",
        text: t(
          "Current cover accent: {color}. Choose a palette and the target; the chat will confirm which colors changed.",
          { color: accent },
        ),
        palettes: options,
      },
    ]
  }

  function showSections(
    text: string,
    t: WaI18n["t"],
    blocks: BlockNode[],
    selected: CanvasSelection | null,
  ) {
    const anchor = sectionAnchor(blocks, selected?.key ?? null)
    chat = [
      ...chat,
      { from: "user", text },
      {
        from: "assistant",
        text: t(
          "Choose a section type and whether it goes before or after the selected section. The chat will confirm exactly where it was added.",
        ),
        section: { anchor },
      },
    ]
  }

  function applyColors(index: number, palette: Palette, scope: PaletteScope) {
    const { t, selected, onpalette } = getDeps()
    const key = scope === "selected" ? (selected?.key ?? null) : null
    if (scope === "selected" && !key) return
    onpalette?.(palette.colors, key)
    const values = {
      name: palette.name,
      block: selected?.text || selected?.title || "",
      ...palette.colors,
    }
    let summary: string
    if (scope === "site") {
      summary = t(
        "Applied palette “{name}” to the whole site: cover overlay {accent}, background {background}, text {text}.",
        values,
      )
    } else if (selected?.type === "core/cover") {
      summary = t(
        "Applied palette “{name}” to the selected {block}: cover overlay {accent}, text color {text}.",
        values,
      )
    } else if (selected?.type === "core/group") {
      summary = t(
        "Applied palette “{name}” to the selected {block}: background {background}, text color {text}.",
        values,
      )
    } else {
      summary = t("Applied palette “{name}” to the selected {block}: text color {text}.", values)
    }
    chat = [
      ...chat.map((message, at) => (at === index ? { ...message, palettes: undefined } : message)),
      { from: "assistant", text: summary },
    ]
  }

  function applyCustomColor(index: number, color: string, role: ColorRole, scope: PaletteScope) {
    const { t, selected, oncolor } = getDeps()
    const key = scope === "selected" ? (selected?.key ?? null) : null
    if (scope === "selected" && !key) return
    oncolor?.(color, role, key)
    const values = { color, block: selected?.text || selected?.title || "" }
    let summary: string
    if (scope === "site") {
      summary =
        role === "accent"
          ? t("Changed the whole site's cover overlay to {color}.", values)
          : role === "background"
            ? t("Changed the whole site's background to {color}.", values)
            : t("Changed the whole site's text color to {color}.", values)
    } else {
      summary =
        role === "accent"
          ? t("Changed the selected {block} cover overlay to {color}.", values)
          : role === "background"
            ? t("Changed the selected {block} background to {color}.", values)
            : t("Changed the selected {block} text color to {color}.", values)
    }
    chat = [
      ...chat.map((message, at) => (at === index ? { ...message, palettes: undefined } : message)),
      { from: "assistant", text: summary },
    ]
  }

  function applySection(index: number, template: SectionTemplateId, placement: SectionPlacement) {
    const { t, oninsert } = getDeps()
    const anchor = chat[index]?.section?.anchor ?? null
    const targetKey =
      anchor && (placement === "before" || placement === "after") ? anchor.key : null
    oninsert?.(template, targetKey, placement)
    const label = t(SECTION_TEMPLATES.find((item) => item.id === template)?.name ?? template)
    const values = { template: label, anchor: anchor?.label ?? "" }
    const summary =
      placement === "before"
        ? t("Added a new {template} before the {anchor} section.", values)
        : placement === "after"
          ? t("Added a new {template} after the {anchor} section.", values)
          : placement === "top"
            ? t("Added a new {template} at the top of the page.", values)
            : t("Added a new {template} at the end of the page.", values)
    chat = [
      ...chat.map((message, at) => (at === index ? { ...message, section: undefined } : message)),
      { from: "assistant", text: summary },
    ]
  }

  async function createEntry(text: string, kind: "pages" | "posts", t: WaI18n["t"]) {
    const next = [...chat, { from: "user" as const, text }]
    chat = next
    loading = true
    const singular = kind === "pages" ? "page" : "post"
    const collection = kind === "pages" ? "Pages" : "Posts"
    const title = kind === "pages" ? "New page" : "New post"
    const failure = kind === "pages" ? "Could not create the page." : "Could not create the post."
    try {
      const response = await fetch("/wa-api/entries", {
        method: "POST",
        headers: { "content-type": "application/json", "X-WA-Request": "1" },
        body: JSON.stringify({
          collection: kind,
          title,
          slug: `${kind === "pages" ? "new-page" : "new-post"}-${Date.now().toString(36)}`,
          contentFormat: "markdown",
          content: `# ${title}\n`,
        }),
      })
      const body = (await response.json().catch(() => null)) as {
        success?: boolean
        data?: { title?: string | null }
        error?: { message?: string }
      } | null
      if (!response.ok || !body?.success) {
        throw new Error(body?.error?.message ?? t(failure))
      }
      chat = [
        ...chat,
        {
          from: "assistant",
          text: t("Created a draft {kind} “{title}”. You can edit it in {collection}.", {
            kind: t(singular),
            title: body.data?.title || title,
            collection: t(collection),
          }),
        },
      ]
    } catch (error) {
      chat = [
        ...chat,
        {
          from: "assistant",
          text: error instanceof Error ? error.message : t(failure),
        },
      ]
    } finally {
      loading = false
    }
  }

  async function ask(text: string) {
    if (loading) return
    const { t, selected, blocks, context, locale, palettes } = getDeps()
    const value = text.trim()
    prompt = ""
    if (isAddPage(value, t)) return void createEntry(value, "pages", t)
    if (isAddPost(value, t)) return void createEntry(value, "posts", t)
    if (isCustomizeColors(value, t)) return showPalettes(value, t, palettes)
    if (isAddSection(value, t)) return showSections(value, t, blocks, selected)
    if (isWhatElse(value, t)) return respond(value, capabilities(t))
    if (same(value, "Change page layout", t)) {
      return respond(
        value,
        t(
          "This editor has no layout panel yet. You can move sections up or down, delete them, or add a new section. Which section do you want to change?",
        ),
      )
    }
    if (same(value, "Choose new fonts", t)) {
      return respond(
        value,
        t(
          "Font settings are not available in this editor yet. You can choose a color palette, add a section, or edit text on the canvas.",
        ),
      )
    }

    const next = [...chat, { from: "user" as const, text: value }]
    chat = next
    loading = true
    try {
      const reply = await requestChat(next, {
        mode: "assistant",
        context: context || (selected ? `${selected.title} (${selected.type})` : undefined),
        locale,
      })
      chat = [...chat, { from: "assistant", text: reply }]
    } catch (error) {
      chat = [...chat, { from: "assistant", text: chatErrorText(error, t) }]
    } finally {
      loading = false
    }
  }

  return {
    get chat() {
      return chat
    },
    get loading() {
      return loading
    },
    get prompt() {
      return prompt
    },
    set prompt(value: string) {
      prompt = value
    },
    ask,
    applyColors,
    applyCustomColor,
    applySection,
  }
}
