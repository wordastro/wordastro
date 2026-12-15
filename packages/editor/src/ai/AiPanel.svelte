<script lang="ts">
// The editor's AI panel (docs/09 AIB4–AIB8): build steps, quick actions, chat and the prompt box
// with the selected block as context. Quick actions are deterministic and work without a provider
// ("Customize colors" palette + custom picker, "Add new section" with before/after placement,
// "What else can you do?"); other prompts go to the configured AI provider with design context.

import type { BlockNode } from "@wa/blocks"
import type { WaI18n } from "@wa/i18n"
import {
  Copy,
  EllipsisVertical,
  History,
  Image,
  LayoutTemplate,
  ThumbsDown,
  ThumbsUp,
  X,
} from "@wa/icons/svelte"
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
import BuildSteps from "./BuildSteps.svelte"
import { chatErrorText, requestChat } from "./chat.ts"
import PalettePicker from "./PalettePicker.svelte"
import PromptBox from "./PromptBox.svelte"
import SectionPicker from "./SectionPicker.svelte"
import { type ChatMessage, NEXT_STEPS } from "./texts.ts"

interface Props {
  t: WaI18n["t"]
  selected?: CanvasSelection | null
  /** Build still running: shows the steps done so far and no suggestions (AIB4). */
  progress?: number | null
  locale?: string
  /** Concise design/selection state for the server prompt. */
  context?: string
  blocks?: BlockNode[]
  /** Palettes derived from the current design's cover accent. */
  palettes?: Palette[]
  onclose?: () => void
  onclearcontext?: () => void
  /** Applies a palette to the selected block (`key`) or the whole site (`key: null`). */
  onpalette?: (colors: PaletteColors, key: string | null) => void
  oncolor?: (color: string, role: ColorRole, key: string | null) => void
  oninsert?: (
    template: SectionTemplateId,
    targetKey: string | null,
    placement: SectionPlacement,
  ) => void
}

interface PanelMessage extends ChatMessage {
  palettes?: Palette[]
  section?: { anchor: SectionAnchor | null }
}

let {
  t,
  selected = null,
  progress = null,
  locale = "en",
  context,
  blocks = [],
  palettes = [],
  onclose,
  onclearcontext,
  onpalette,
  oncolor,
  oninsert,
}: Props = $props()
let prompt = $state("")
let chat = $state<PanelMessage[]>([])
let loading = $state(false)
let rated = $state<"up" | "down" | null>(null)
let scroller = $state<HTMLElement>()
const options = $derived(palettes.length > 0 ? palettes : suggestPalettes([]))

$effect(() => {
  void chat.length
  void loading
  if (scroller) scroller.scrollTo({ top: scroller.scrollHeight })
})

const same = (text: string, label: string) =>
  text.trim().toLowerCase() === label.toLowerCase() || text.trim() === t(label)
const isCustomizeColors = (text: string) =>
  /^customize colou?rs?$/i.test(text.trim()) || same(text, "Customize colors")
const isAddSection = (text: string) =>
  /^(add|insert) (a |an )?(new )?section$/i.test(text.trim()) || same(text, "Add new section")
const isWhatElse = (text: string) =>
  /^(what else can you do\??|help)$/i.test(text.trim()) || same(text, "What else can you do?")
const isAddPage = (text: string) =>
  /^add new page$/i.test(text.trim()) || same(text, "Add new page")
const isAddPost = (text: string) =>
  /^add new post$/i.test(text.trim()) || same(text, "Add new post")

function respond(text: string, reply: string) {
  chat = [...chat, { from: "user", text }, { from: "assistant", text: reply }]
}

function capabilities(): string {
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

function showPalettes(text: string) {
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

function showSections(text: string) {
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
  const anchor = chat[index]?.section?.anchor ?? null
  const targetKey = anchor && (placement === "before" || placement === "after") ? anchor.key : null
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

async function createEntry(text: string, kind: "pages" | "posts") {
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
  const value = text.trim()
  prompt = ""
  if (isAddPage(value)) return void createEntry(value, "pages")
  if (isAddPost(value)) return void createEntry(value, "posts")
  if (isCustomizeColors(value)) return showPalettes(value)
  if (isAddSection(value)) return showSections(value)
  if (isWhatElse(value)) return respond(value, capabilities())
  if (same(value, "Change page layout")) {
    return respond(
      value,
      t(
        "This editor has no layout panel yet. You can move sections up or down, delete them, or add a new section. Which section do you want to change?",
      ),
    )
  }
  if (same(value, "Choose new fonts")) {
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

const chip = $derived(
  selected
    ? { label: selected.title, icon: selected.type === "core/image" ? Image : LayoutTemplate }
    : null,
)
const icon =
  "flex size-8 items-center justify-center rounded-xs text-white hover:text-primary focus-visible:shadow-wa-focus"
const feedback =
  "flex size-7 items-center justify-center text-white/80 hover:text-white aria-pressed:text-primary"
</script>

<aside aria-label={t("AI assistant")} class="flex h-full w-[375px] shrink-0 flex-col bg-wa-control text-white">
  <div class="flex h-[68px] shrink-0 items-center justify-end gap-2 px-4">
    <button type="button" aria-label={t("Options")} title={t("Not configured")} class={icon} disabled><EllipsisVertical size={20} /></button>
    <button type="button" aria-label={t("History")} title={t("Not configured")} class={icon} disabled><History size={20} /></button>
    {#if onclose}<button type="button" aria-label={t("Close")} class={icon} onclick={onclose}><X size={22} /></button>{/if}
  </div>
  <div bind:this={scroller} data-ai-scroll class="flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto px-6 pb-4">
    <BuildSteps {t} done={progress ?? undefined} />
    {#if progress === null}
      <div class="flex flex-col gap-4">
        <p class="text-[15px] leading-[1.6]">{t("Your site is ready! What would you like to do next?")}</p>
        <div class="flex flex-col rounded-sm border border-white/15">
          {#each NEXT_STEPS as step}
            <button type="button" class="h-[52px] border-b border-white/15 px-4 text-start text-admin font-medium last:border-b-0 hover:bg-white/5 focus-visible:shadow-wa-focus" onclick={() => ask(t(step))}>{t(step)}</button>
          {/each}
        </div>
        <div class="flex gap-2">
          <button type="button" aria-label={t("Good response")} aria-pressed={rated === "up"} class={feedback} onclick={() => (rated = "up")}><ThumbsUp size={20} strokeWidth={1.5} /></button>
          <button type="button" aria-label={t("Bad response")} aria-pressed={rated === "down"} class={feedback} onclick={() => (rated = "down")}><ThumbsDown size={20} strokeWidth={1.5} /></button>
          <button type="button" aria-label={t("Copy")} class={feedback} onclick={() => navigator.clipboard?.writeText(t("Your site is ready! What would you like to do next?"))}><Copy size={20} strokeWidth={1.5} /></button>
        </div>
      </div>
      {#each chat as message, index (index)}
        {#if message.from === "user"}
          <p class="ms-auto max-w-[85%] rounded-2xl bg-white/10 px-4 py-2 text-[15px]">{message.text}</p>
        {:else}
          <p class="whitespace-pre-wrap text-[15px] text-white/80">{message.text}</p>
          {#if message.palettes}
            <PalettePicker
              {t}
              palettes={message.palettes}
              {selected}
              onapply={(palette, scope) => applyColors(index, palette, scope)}
              oncolor={(color, role, scope) => applyCustomColor(index, color, role, scope)}
            />
          {:else if message.section !== undefined}
            <SectionPicker {t} anchor={message.section.anchor} oninsert={(template, placement) => applySection(index, template, placement)} />
          {/if}
        {/if}
      {/each}
      {#if loading}
        <p role="status" class="text-[15px] text-white/60">{t("Thinking…")}</p>
      {/if}
    {/if}
  </div>
  <div class="flex shrink-0 flex-col gap-3 px-4 pb-4">
    {#if selected?.type === "core/image"}
      <div class="flex gap-2">
        <button type="button" class="rounded-sm border border-white/20 px-3 py-1.5 text-admin hover:bg-white/5" onclick={() => ask(t("Generate image"))}>{t("Generate image")}</button>
        <button type="button" class="rounded-sm border border-white/20 px-3 py-1.5 text-admin hover:bg-white/5" onclick={() => ask(t("Edit image"))}>{t("Edit image")}</button>
      </div>
    {/if}
    <PromptBox {t} bind:value={prompt} placeholder={t("Ask anything…")} {chip} busy={loading} onclearchip={onclearcontext} onsend={ask} />
  </div>
</aside>
