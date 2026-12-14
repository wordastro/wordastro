<script lang="ts">
// Inline palette picker in the assistant chat (docs/09 §2.5): presets derived from the current
// cover accent plus a custom color picker (any #hex), with an explicit target (selected block or
// whole site) and the exact color roles that will change before applying.
import { msg, type WaI18n } from "@wa/i18n"
import { type ColorRole, canColorBlock, type Palette, type PaletteScope } from "../site/palette.ts"
import type { CanvasSelection } from "../site/protocol.ts"

interface Props {
  t: WaI18n["t"]
  palettes: Palette[]
  selected?: CanvasSelection | null
  onapply: (palette: Palette, scope: PaletteScope) => void
  oncolor?: (color: string, role: ColorRole, scope: PaletteScope) => void
}

let { t, palettes, selected = null, onapply, oncolor }: Props = $props()
const eligible = $derived(Boolean(selected && canColorBlock(selected.type)))
// svelte-ignore state_referenced_locally
let chosen = $state(0)
// svelte-ignore state_referenced_locally
let scope = $state<PaletteScope>(eligible ? "selected" : "site")
let custom = $state("#2f6b4f")
let role = $state<ColorRole>("text")
const active = $derived(palettes[chosen] ?? palettes[0])
const validColor = $derived(/^#[0-9a-f]{6}$/i.test(custom.trim()))
const roles = [
  ["background", msg("Background")],
  ["text", msg("Text")],
  ["accent", msg("Accent")],
  ["muted", msg("Muted")],
] as const
const ROLE_LABELS: Record<ColorRole, string> = {
  accent: msg("Cover overlay"),
  background: msg("Background"),
  text: msg("Text"),
}
const availableRoles = $derived.by<ColorRole[]>(() => {
  if (scope === "site") return ["accent", "background", "text"]
  if (selected?.type === "core/cover") return ["accent", "text"]
  if (selected?.type === "core/group") return ["background", "text"]
  return ["text", "background"]
})
$effect(() => {
  if (!availableRoles.includes(role)) role = availableRoles[0] ?? "text"
})
const targetClass =
  "flex-1 rounded-xs px-2 py-1 text-admin-xs font-medium text-white/70 hover:text-white focus-visible:shadow-wa-focus aria-pressed:bg-white/15 aria-pressed:text-white"
const roleClass =
  "rounded-xs px-2 py-1 text-admin-xs text-white/70 hover:text-white focus-visible:shadow-wa-focus aria-pressed:bg-white/15 aria-pressed:text-white"
const action =
  "h-9 rounded-sm bg-primary px-3 text-admin font-medium text-primary-foreground hover:bg-wa-primary-hover focus-visible:shadow-wa-focus disabled:opacity-40"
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
          {#each roles as [swatchRole]}
            <span
              aria-hidden="true"
              style:--swatch={palette.colors[swatchRole]}
              class="size-4 rounded-full border border-wa-nav-tab bg-(--swatch)"
            ></span>
          {/each}
        </span>
      </button>
    {/each}
  </div>
  {#if active}
    <dl class="grid grid-cols-2 gap-x-4 gap-y-1 text-admin-xs text-white/70">
      {#each roles as [swatchRole, label]}
        <div class="flex justify-between gap-2">
          <dt>{t(label)}</dt>
          <dd class="font-mono text-white/90">{active.colors[swatchRole]}</dd>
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
    <button type="button" class={action} onclick={() => active && onapply(active, scope)}>{t("Apply palette")}</button>
  {/if}

  <div class="flex flex-col gap-2 border-t border-white/15 pt-3" data-custom-color>
    <div class="flex items-center justify-between gap-2">
      <label class="text-admin-xs font-medium uppercase" for="wa-custom-color">{t("Custom color")}</label>
      <input
        id="wa-custom-color"
        type="color"
        aria-label={t("Custom color")}
        class="h-7 w-10 cursor-pointer rounded-xs border border-white/15 bg-transparent p-0"
        value={custom}
        oninput={(event) => (custom = event.currentTarget.value)}
      />
    </div>
    <label class="flex items-center gap-2 text-admin-xs text-white/70">
      <span>{t("Hex color")}</span>
      <input
        class="h-8 min-w-0 flex-1 rounded-xs border border-white/15 bg-white/5 px-2 font-mono text-admin text-white outline-none focus-visible:shadow-wa-focus"
        aria-label={t("Hex color")}
        aria-invalid={!validColor}
        maxlength="7"
        value={custom}
        oninput={(event) => (custom = event.currentTarget.value.trim())}
      />
    </label>
    <div role="group" aria-label={t("Color target")} class="flex flex-wrap gap-1">
      {#each availableRoles as item}
        <button type="button" aria-pressed={role === item} class={roleClass} onclick={() => (role = item)}>{t(ROLE_LABELS[item])}</button>
      {/each}
    </div>
    <p class="text-admin-xs text-white/70">
      {selected && scope === "selected"
        ? t("Will set {role} of the selected {name} to the chosen color.", { role: t(ROLE_LABELS[role]).toLowerCase(), name: selected.text || selected.title })
        : t("Will set {role} of the whole site to the chosen color.", { role: t(ROLE_LABELS[role]).toLowerCase() })}
    </p>
    <button
      type="button"
      class={action}
      disabled={!validColor || !oncolor}
      onclick={() => validColor && oncolor?.(custom.trim().toLowerCase(), role, scope)}
    >{t("Apply color")}</button>
  </div>
</div>
