<script lang="ts">
// Style panels (docs/07 §4.6) opened by `supports`, in the reference's order: Typography,
// Background, Dimensions, Border, Elements. They only write the `style` object; turning it into
// classes is `@wa/style`'s job at render time (docs/08). The device switcher edits the chosen
// breakpoint (mobile → base, tablet → md, desktop → lg; docs/07 Responsive).
import type { BlockNode, BlockSupports } from "@wa/blocks"
import { Laptop, SlidersHorizontal, Smartphone, Tablet } from "@wa/icons/svelte"
import { FIELD, getEditorContext, LABEL } from "../context.ts"
import ColorControl from "./ColorControl.svelte"
import {
  clearStyleAt,
  DEVICE_VARIANT,
  type Device,
  inheritedAt,
  setStyleAt,
  styleAt,
} from "./fields.ts"
import ToolsPanel from "./ToolsPanel.svelte"

let { node, supports }: { node: BlockNode; supports: BlockSupports } = $props()
const { store, t } = getEditorContext()

// Copies of `@wa/style`'s COLOR_TOKENS; the editor does not depend on the compiler.
const COLORS = [
  "surface",
  "contrast",
  "accent-1",
  "accent-2",
  "accent-3",
  "accent-4",
  "accent-5",
  "accent-6",
]
/** The reference's S…XXL presets as font size tokens. */
const SIZES = [
  ["S", "sm"],
  ["M", "base"],
  ["L", "lg"],
  ["XL", "xl"],
  ["XXL", "2xl"],
]
const color = (part: "text" | "background" | "gradient" | "link") =>
  supports.color === true || (typeof supports.color === "object" && Boolean(supports.color[part]))
const spacing = $derived(supports.spacing || supports.dimensions)
const hasPanels = $derived(
  Boolean(supports.typography || supports.color || spacing || supports.border),
)
let custom = $state(false)
let device = $state<Device>("desktop")
const variant = $derived(DEVICE_VARIANT[device])
const at = (path: string) => styleAt(node.style, path.split("."), variant)
const inherited = (path: string) => inheritedAt(node.style, path.split("."), variant)
const fontSize = $derived(at("typography.fontSize"))
const preset = $derived(SIZES.some(([, token]) => token === fontSize))
const deviceButton =
  "flex size-7 items-center justify-center rounded-xs text-wa-table-cell hover:text-primary focus-visible:shadow-wa-focus aria-pressed:bg-wa-control aria-pressed:text-white"

function set(path: string, value: string) {
  store.update(
    node._key,
    (current) => {
      const style = setStyleAt(current.style, path.split("."), value.trim(), variant)
      return { ...current, style: Object.keys(style).length ? style : undefined }
    },
    `style:${node._key}:${device}:${path}`,
  )
}
const reset =
  (...paths: string[]) =>
  () => {
    store.update(
      node._key,
      (current) => {
        let style = current.style
        for (const path of paths) style = clearStyleAt(style, path.split("."))
        return { ...current, style: style && Object.keys(style).length ? style : undefined }
      },
      `style:${node._key}:reset`,
    )
  }
</script>

{#if hasPanels}
  <div class="flex items-center justify-between border-b border-wa-nav-tab px-4 py-2 text-admin">
    <span class="text-admin-xs font-medium uppercase">{t("Device")}</span>
    <div role="group" aria-label={t("Device")} class="flex items-center gap-1">
      <button type="button" aria-label={t("Desktop")} title={t("Desktop")} aria-pressed={device === "desktop"} class={deviceButton} onclick={() => (device = "desktop")}>
        <Laptop size={18} strokeWidth={1.5} />
      </button>
      <button type="button" aria-label={t("Tablet")} title={t("Tablet")} aria-pressed={device === "tablet"} class={deviceButton} onclick={() => (device = "tablet")}>
        <Tablet size={18} strokeWidth={1.5} />
      </button>
      <button type="button" aria-label={t("Mobile")} title={t("Mobile")} aria-pressed={device === "mobile"} class={deviceButton} onclick={() => (device = "mobile")}>
        <Smartphone size={18} strokeWidth={1.5} />
      </button>
    </div>
  </div>
{/if}
{#if supports.typography || color("text")}
  <ToolsPanel title={t("Typography")} onreset={reset("color.text", "typography.fontSize")}>
    {#if color("text")}
      <ColorControl label={t("Color")} value={at("color.text")} tokens={COLORS} onchange={(value) => set("color.text", value)} />
    {/if}
    {#if supports.typography}
      <div class="flex flex-col gap-2">
        <div class="flex h-4 items-center justify-between">
          <span id="font-size-label" class="text-admin-xs font-medium uppercase">{t("Font size")}</span>
          <button type="button" aria-label={t("Set custom size")} aria-pressed={custom || (Boolean(fontSize) && !preset)} class="flex size-6 items-center justify-center rounded-xs hover:text-primary focus-visible:shadow-wa-focus aria-pressed:text-primary" onclick={() => (custom = !custom)}>
            <SlidersHorizontal size={20} strokeWidth={1.5} />
          </button>
        </div>
        {#if custom || (fontSize && !preset)}
          <input class={FIELD} aria-labelledby="font-size-label" placeholder={inherited("typography.fontSize") || t("Token or custom value")} value={fontSize} oninput={(event) => set("typography.fontSize", event.currentTarget.value)} />
        {:else}
          <div role="radiogroup" aria-labelledby="font-size-label" class="flex h-10 items-stretch rounded-xs border border-wa-nav-tab p-1">
            {#each SIZES as [label, token]}
              <button type="button" role="radio" aria-checked={fontSize === token} title={token} class="flex-1 rounded-xs text-admin-xs text-wa-table-cell hover:text-wa-control focus-visible:shadow-wa-focus aria-checked:bg-wa-control aria-checked:text-white" onclick={() => set("typography.fontSize", fontSize === token ? "" : token)}>{label}</button>
            {/each}
          </div>
        {/if}
      </div>
    {/if}
  </ToolsPanel>
{/if}
{#if color("background") || color("gradient")}
  <ToolsPanel title={t("Background")} onreset={reset("color.background", "color.gradient")}>
    <div class="flex flex-col [&>*+*]:border-t-0">
      {#if color("background")}
        <ColorControl label={t("Color")} value={at("color.background")} tokens={COLORS} onchange={(value) => set("color.background", value)} />
      {/if}
      {#if color("gradient")}
        <ColorControl label={t("Gradient")} value={at("color.gradient")} onchange={(value) => set("color.gradient", value)} />
      {/if}
    </div>
  </ToolsPanel>
{/if}
{#if spacing}
  <ToolsPanel title={t("Dimensions")} mode="add">
    {#each [["spacing.padding.all", t("Padding")], ["spacing.margin.all", t("Margin")]] as [path, label]}
      <label class={LABEL}>
        {label}
        <input class={FIELD} placeholder={inherited(path) || t("Token or custom value")} value={at(path)} oninput={(event) => set(path, event.currentTarget.value)} />
      </label>
    {/each}
  </ToolsPanel>
{/if}
{#if supports.border}
  <ToolsPanel title={t("Border")} mode="add">
    {#each [["border.width.all", t("Width")], ["border.radius.all", t("Radius")]] as [path, label]}
      <label class={LABEL}>
        {label}
        <input class={FIELD} placeholder={inherited(path) || t("Token or custom value")} value={at(path)} oninput={(event) => set(path, event.currentTarget.value)} />
      </label>
    {/each}
    <ColorControl label={t("Color")} value={at("border.color")} tokens={COLORS} onchange={(value) => set("border.color", value)} />
  </ToolsPanel>
{/if}
{#if color("link")}
  <ToolsPanel title={t("Elements")} mode="add">
    <ColorControl label={t("Link")} value={at("color.link")} tokens={COLORS} onchange={(value) => set("color.link", value)} />
  </ToolsPanel>
{/if}
