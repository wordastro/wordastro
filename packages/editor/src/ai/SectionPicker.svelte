<script lang="ts">
// Inline "Add new section" picker in the assistant chat: choose a section template and an explicit
// placement before/after the section holding the selected block (or top/end without a selection).
import type { WaI18n } from "@wa/i18n"
import {
  SECTION_TEMPLATES,
  type SectionAnchor,
  type SectionPlacement,
  type SectionTemplateId,
} from "../site/sections.ts"

interface Props {
  t: WaI18n["t"]
  anchor: SectionAnchor | null
  oninsert: (template: SectionTemplateId, placement: SectionPlacement) => void
}

let { t, anchor, oninsert }: Props = $props()
// svelte-ignore state_referenced_locally
let chosen = $state<SectionTemplateId>("text")
// svelte-ignore state_referenced_locally
let placement = $state<SectionPlacement>(anchor ? "after" : "end")
const buttonClass =
  "flex flex-col gap-1 rounded-sm border border-white/15 bg-white/5 p-2.5 text-start hover:bg-white/10 focus-visible:shadow-wa-focus aria-pressed:border-primary aria-pressed:bg-white/15"
const placeClass =
  "flex-1 rounded-xs px-2 py-1 text-admin-xs font-medium text-white/70 hover:text-white focus-visible:shadow-wa-focus aria-pressed:bg-white/15 aria-pressed:text-white"
const action =
  "h-9 rounded-sm bg-primary px-3 text-admin font-medium text-primary-foreground hover:bg-wa-primary-hover focus-visible:shadow-wa-focus"
</script>

<div class="flex flex-col gap-3 rounded-sm border border-white/15 bg-white/5 p-3" data-section-picker>
  <div role="group" aria-label={t("Section type")} class="flex flex-col gap-2">
    {#each SECTION_TEMPLATES as template (template.id)}
      <button
        type="button"
        aria-pressed={chosen === template.id}
        class={buttonClass}
        onclick={() => (chosen = template.id)}
      >
        <span class="text-admin font-medium">{t(template.name)}</span>
        <span class="text-admin-xs text-white/60">{t(template.description)}</span>
      </button>
    {/each}
  </div>
  <div role="group" aria-label={t("Position")} class="flex items-stretch rounded-xs border border-white/15 p-1">
    {#if anchor}
      <button type="button" aria-pressed={placement === "before"} class={placeClass} onclick={() => (placement = "before")}>{t("Before {name}", { name: anchor.label })}</button>
      <button type="button" aria-pressed={placement === "after"} class={placeClass} onclick={() => (placement = "after")}>{t("After {name}", { name: anchor.label })}</button>
    {:else}
      <button type="button" aria-pressed={placement === "top"} class={placeClass} onclick={() => (placement = "top")}>{t("At the top")}</button>
      <button type="button" aria-pressed={placement === "end"} class={placeClass} onclick={() => (placement = "end")}>{t("At the end")}</button>
    {/if}
  </div>
  <p class="text-admin text-white/70">
    {anchor
      ? placement === "before"
        ? t("Will add before the {name} section.", { name: anchor.label })
        : t("Will add after the {name} section.", { name: anchor.label })
      : placement === "top"
        ? t("Will add at the top of the page.")
        : t("Will add at the end of the page.")}
  </p>
  <button type="button" class={action} onclick={() => oninsert(chosen, placement)}>{t("Add section")}</button>
</div>
