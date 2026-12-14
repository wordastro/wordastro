<script lang="ts">
// The editor's AI panel (docs/09 AIB4–AIB8): build steps, "Your site is ready!" with next-step
// suggestions and feedback, the chat, and the prompt box with the selected block as context.
// "Customize colors" opens a palette picker that applies real block styles; other prompts go to
// the configured provider with the current selection as context.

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
  type Palette,
  type PaletteColors,
  type PaletteScope,
  suggestPalettes,
} from "../site/palette.ts"
import type { CanvasSelection } from "../site/protocol.ts"
import BuildSteps from "./BuildSteps.svelte"
import { chatErrorText, requestChat } from "./chat.ts"
import PalettePicker from "./PalettePicker.svelte"
import PromptBox from "./PromptBox.svelte"
import { type ChatMessage, NEXT_STEPS } from "./texts.ts"

interface Props {
  t: WaI18n["t"]
  selected?: CanvasSelection | null
  /** Build still running: shows the steps done so far and no suggestions (AIB4). */
  progress?: number | null
  locale?: string
  /** Concise design/selection state for the server prompt. */
  context?: string
  /** Palettes derived from the current design's cover accent. */
  palettes?: Palette[]
  onclose?: () => void
  onclearcontext?: () => void
  /** Applies a palette to the selected block (`key`) or the whole site (`key: null`). */
  onpalette?: (colors: PaletteColors, key: string | null) => void
}

interface PanelMessage extends ChatMessage {
  palettes?: Palette[]
}

let {
  t,
  selected = null,
  progress = null,
  locale = "en",
  context,
  palettes = [],
  onclose,
  onclearcontext,
  onpalette,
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

function isCustomizeColors(text: string): boolean {
  const value = text.trim()
  return /^customize colou?rs?$/i.test(value) || value === t("Customize colors")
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

async function ask(text: string) {
  if (loading) return
  prompt = ""
  if (isCustomizeColors(text)) {
    showPalettes(text)
    return
  }
  const next = [...chat, { from: "user" as const, text }]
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
            <PalettePicker {t} palettes={message.palettes} {selected} onapply={(palette, scope) => applyColors(index, palette, scope)} />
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
