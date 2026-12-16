
<script lang="ts">
// Design chat body: build steps, quick actions, conversation turns with palette/section pickers.
import type { WaI18n } from "@wa/i18n"
import { Copy, ThumbsDown, ThumbsUp } from "@wa/icons/svelte"
import type { ColorRole, Palette, PaletteScope } from "../../site/palette.ts"
import type { CanvasSelection } from "../../site/protocol.ts"
import type { SectionPlacement, SectionTemplateId } from "../../site/sections.ts"
import BuildSteps from "../BuildSteps.svelte"
import type { PanelMessage } from "../designChat.svelte.ts"
import PalettePicker from "../PalettePicker.svelte"
import SectionPicker from "../SectionPicker.svelte"
import { NEXT_STEPS } from "../texts.ts"

interface Props {
  t: WaI18n["t"]
  progress?: number | null
  chat: PanelMessage[]
  selected?: CanvasSelection | null
  loading: boolean
  onask: (text: string) => void
  onpalette: (index: number, palette: Palette, scope: PaletteScope) => void
  oncolor: (index: number, color: string, role: ColorRole, scope: PaletteScope) => void
  onsection: (index: number, template: SectionTemplateId, placement: SectionPlacement) => void
}

let {
  t,
  progress = null,
  chat,
  selected = null,
  loading,
  onask,
  onpalette,
  oncolor,
  onsection,
}: Props = $props()
let rated = $state<"up" | "down" | null>(null)
let scroller = $state<HTMLElement>()

$effect(() => {
  void chat.length
  void loading
  if (scroller) scroller.scrollTo({ top: scroller.scrollHeight })
})

const feedback =
  "flex size-7 items-center justify-center text-white/80 hover:text-white aria-pressed:text-primary"
</script>

<div bind:this={scroller} data-ai-scroll class="flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto px-6 pb-4">
  <BuildSteps {t} done={progress ?? undefined} />
  {#if progress === null}
    <div class="flex flex-col gap-4">
      <p class="text-[15px] leading-[1.6]">{t("Your site is ready! What would you like to do next?")}</p>
      <div class="flex flex-col rounded-sm border border-white/15">
        {#each NEXT_STEPS as step}
          <button type="button" class="h-[52px] border-b border-white/15 px-4 text-start text-admin font-medium last:border-b-0 hover:bg-white/5 focus-visible:shadow-wa-focus" onclick={() => onask(t(step))}>{t(step)}</button>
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
            onapply={(palette, scope) => onpalette(index, palette, scope)}
            oncolor={(color, role, scope) => oncolor(index, color, role, scope)}
          />
        {:else if message.section !== undefined}
          <SectionPicker {t} anchor={message.section.anchor} oninsert={(template, placement) => onsection(index, template, placement)} />
        {/if}
      {/if}
    {/each}
    {#if loading}
      <p role="status" class="text-[15px] text-white/60">{t("Thinking…")}</p>
    {/if}
  {/if}
</div>
