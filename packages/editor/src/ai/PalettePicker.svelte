<script lang="ts">
// Inline palette picker in the assistant chat (docs/09 §2.5): shows palettes derived from the
// current cover accent, an explicit target (selected block or whole site), and the exact color
// roles that will change before applying.
import { msg, type WaI18n } from "@wa/i18n"
import { canColorBlock, type Palette, type PaletteScope } from "../site/palette.ts"
import type { CanvasSelection } from "../site/protocol.ts"

interface Props {
  t: WaI18n["t"]
  palettes: Palette[]
  selected?: CanvasSelection | null
  onapply: (palette: Palette, scope: PaletteScope) => void
}

let { t, palettes, selected = null, onapply }: Props = $props()
const eligible = $derived(Boolean(selected && canColorBlock(selected.type)))
// svelte-ignore state_referenced_locally
let chosen = $state(0)
// svelte-ignore state_referenced_locally
let scope = $state<PaletteScope>(eligible ? "selected" : "site")
const active = $derived(palettes[chosen] ?? palettes[0])
const roles = [
  ["background", msg("Background")],
  ["text", msg("Text")],
  ["accent", msg("Accent")],
  ["muted", msg("Muted")],
] as const
const targetClass =
  "flex-1 rounded-xs px-2 py-1 text-admin-xs font-medium text-white/70 hover:text-white focus-visible:shadow-wa-focus aria-pressed:bg-white/15 aria-pressed:text-white"
</script>

<div class="flex flex-col gap-3 rounded-sm border border-white/15 bg-white/5 p-3" data-palette-picker>
  <div role="group" aria-label={t("Target")} class="flex items-stretch rounded-xs border border-white/15 p-1">
    {#if eligible && selected}
      <button type="button" aria-pressed={scope === "selected"} class={targetClass} onclick={() => (scope = "selected")}>{t("Selected {name}", { name: selected.text || selected.title })}</button>
    {/if}
    <button type="button" aria-pressed={scope === "site"} class={targetClass} onclick={() => (scope = "site")}>{t("Whole site")}</button>
  </div>
  <div class="grid grid-cols-2 gap-2">
    {#each palettes as palette, index (palette.id)}
      <button
        type="button"
        aria-pressed={chosen === index}
        aria-label={t("Palette {name}", { name: palette.name })}
        class="flex flex-col gap-2 rounded-sm bg-card p-2.5 text-start text-wa-control outline-none focus-visible:shadow-wa-focus aria-pressed:outline-2 aria-pressed:outline-offset-2 aria-pressed:outline-primary"
        onclick={() => (chosen = index)}
      >
        <span class="text-admin-xs font-medium">{palette.name}</span>
        <span class="flex gap-1.5">
          {#each roles as [role]}
            <span
              aria-hidden="true"
              style:--swatch={palette.colors[role]}
              class="size-4 rounded-full border border-wa-nav-tab bg-(--swatch)"
            ></span>
          {/each}
        </span>
      </button>
    {/each}
  </div>
  {#if active}
    <dl class="grid grid-cols-2 gap-x-4 gap-y-1 text-admin-xs text-white/70">
      {#each roles as [role, label]}
        <div class="flex justify-between gap-2">
          <dt>{t(label)}</dt>
          <dd class="font-mono text-white/90">{active.colors[role]}</dd>
        </div>
      {/each}
    </dl>
    <p class="text-admin text-white/70">
      {scope === "site"
        ? t("Will change: cover overlay, page background and text colors.")
        : selected?.type === "core/cover"
          ? t("Will change: cover overlay and text color of the selected block.")
          : selected?.type === "core/group"
            ? t("Will change: background and text colors of the selected block.")
            : t("Will change: text color of the selected block.")}
    </p>
    <button
      type="button"
      class="h-9 rounded-sm bg-primary px-3 text-admin font-medium text-primary-foreground hover:bg-wa-primary-hover focus-visible:shadow-wa-focus"
      onclick={() => active && onapply(active, scope)}
    >{t("Apply palette")}</button>
  {/if}
</div>
