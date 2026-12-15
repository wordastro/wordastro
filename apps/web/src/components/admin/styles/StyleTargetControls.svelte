<script lang="ts">
import { onMount } from "svelte"
import { FIELD } from "./data"
import { blockPreview, setStyleToken } from "./store"

interface Labels {
  styleVariations: string
  display: string
  subtitle: string
  annotation: string
  typography: string
  color: string
  colorPicker: string
  font: string
  default: string
  serif: string
  monospace: string
  fontSize: string
  appearance: string
  italic: string
  oblique: string
  lineHeight: string
  letterSpacing: string
}
interface Props {
  typeKey: string
  initialStyle: Record<string, string>
  errors: Record<string, string>
  labels: Labels
}

const hexOf = (input: string) => {
  const trimmed = input.trim()
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed.toLowerCase()
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`.toLowerCase()
  }
  return ""
}
const resolveVar = (name: string) => {
  if (typeof document === "undefined") return ""
  const probe = document.createElement("span")
  probe.style.color = `var(${name})`
  document.body.append(probe)
  const rgb = getComputedStyle(probe).color
  probe.remove()
  const match = rgb.match(/^rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/)
  if (!match) return ""
  const toHex = (part: string) => Number(part).toString(16).padStart(2, "0")
  return `#${toHex(match[1] ?? "0")}${toHex(match[2] ?? "0")}${toHex(match[3] ?? "0")}`
}

let { typeKey, initialStyle, errors, labels }: Props = $props()
let values = $state<Record<string, string>>({ ...initialStyle })
let colorPicker = $state(hexOf(initialStyle.color ?? ""))

function publish(next: Record<string, string>) {
  values = next
  blockPreview.set({ type: typeKey, style: { ...next } })
}

function update(key: string, value: string) {
  publish({ ...values, [key]: value })
}

onMount(() => {
  if (!hexOf(values.color ?? "")) {
    const computed = resolveVar("--foreground")
    if (computed) colorPicker = computed
  }
  blockPreview.set({ type: typeKey, style: { ...values } })
})

function onColorText(event: Event) {
  const value = (event.currentTarget as HTMLInputElement).value
  const hex = hexOf(value)
  if (hex) colorPicker = hex
  update("color", value)
}

function onColorPicker(event: Event) {
  const value = (event.currentTarget as HTMLInputElement).value
  colorPicker = value
  update("color", value)
}

function variation(name: "display" | "subtitle" | "annotation") {
  const next = { ...values }
  if (name === "display") {
    Object.assign(next, {
      fontSize: "XXL",
      lineHeight: "1.1",
      letterSpacing: "-0.02em",
      appearance: "default",
    })
  } else if (name === "subtitle") {
    Object.assign(next, {
      fontSize: "L",
      lineHeight: "1.3",
      letterSpacing: "0em",
      appearance: "default",
    })
  } else {
    Object.assign(next, {
      fontSize: "S",
      lineHeight: "1.5",
      letterSpacing: "0.02em",
      appearance: "default",
    })
  }
  publish(next)
}

const sizes = ["S", "M", "L", "XL", "XXL"] as const
const variations = $derived([
  ["display", labels.display],
  ["subtitle", labels.subtitle],
  ["annotation", labels.annotation],
] as const)

function toggleSize(size: string) {
  update("fontSize", values.fontSize === size ? "" : size)
}
</script>

<div class="flex flex-col gap-4" data-block-controls>
  <input type="hidden" name="do" value="block-style" />
  <input type="hidden" name="block" value={typeKey} />
  <div class="flex flex-col gap-2 border-t border-wa-nav-tab pt-4">
    <p class="text-admin-xs font-semibold uppercase tracking-wide text-wa-control">
      {labels.styleVariations}
    </p>
    <div class="flex flex-col divide-y divide-wa-nav-tab rounded-xs border border-wa-nav-tab">
      {#each variations as [id, label] (id)}
        <button
          type="button"
          data-block-variation={id}
          onclick={() => variation(id)}
          class="flex h-10 items-center px-3 text-start text-admin hover:bg-background focus-visible:shadow-wa-focus"
        >{label}</button>
      {/each}
    </div>
  </div>

  <div class="flex flex-col gap-3 border-t border-wa-nav-tab pt-4">
    <p class="font-medium">{labels.typography}</p>
    <label class="flex flex-col gap-1">
      <span class="flex h-10 items-center gap-2 rounded-xs border border-wa-nav-tab px-2">
        <input
          type="color"
          value={colorPicker || undefined}
          aria-label={labels.colorPicker}
          data-block-color-picker
          oninput={onColorPicker}
          class="size-6 shrink-0 cursor-pointer rounded-full border border-wa-nav-tab bg-transparent p-0"
        />
        <input
          type="text"
          name="blockColor"
          value={values.color ?? ""}
          placeholder={labels.color}
          aria-label={labels.color}
          data-block-field="color"
          oninput={onColorText}
          class="h-full min-w-0 flex-1 bg-transparent text-admin text-wa-control outline-none placeholder:text-wa-table-cell"
        />
      </span>
      {#if errors.color}
        <span role="alert" class="text-destructive">{errors.color}</span>
      {/if}
    </label>
    <label class="flex flex-col gap-1">
      <span class="text-admin-xs font-semibold uppercase tracking-wide">{labels.font}</span>
      <select
        name="blockFont"
        data-block-field="font"
        class={FIELD}
        value={values.font ?? ""}
        onchange={(event) => update("font", event.currentTarget.value)}
      >
        <option value="">{labels.default}</option>
        <option value="serif">{labels.serif}</option>
        <option value="mono">{labels.monospace}</option>
      </select>
    </label>
    <fieldset class="flex flex-col gap-1">
      <legend class="text-admin-xs font-semibold uppercase tracking-wide">{labels.fontSize}</legend>
      <div class="grid grid-cols-5 overflow-hidden rounded-xs border border-wa-nav-tab">
        {#each sizes as size (size)}
          <button
            type="button"
            data-block-size={size}
            aria-pressed={values.fontSize === size ? "true" : "false"}
            onclick={() => toggleSize(size)}
            class:list={[
              "flex h-10 items-center justify-center text-admin hover:bg-background focus-visible:shadow-wa-focus",
              values.fontSize === size && "bg-background font-semibold",
            ]}
          >{size}</button>
        {/each}
      </div>
      <input type="hidden" name="blockFontSize" value={values.fontSize ?? ""} data-block-field="fontSize" />
      {#if errors.fontSize}
        <span role="alert" class="text-destructive">{errors.fontSize}</span>
      {/if}
    </fieldset>
    <label class="flex flex-col gap-1">
      <span class="text-admin-xs font-semibold uppercase tracking-wide">{labels.appearance}</span>
      <select
        name="blockAppearance"
        data-block-field="appearance"
        class={FIELD}
        value={values.appearance ?? ""}
        onchange={(event) => update("appearance", event.currentTarget.value)}
      >
        <option value="">{labels.default}</option>
        <option value="italic">{labels.italic}</option>
        <option value="oblique">{labels.oblique}</option>
      </select>
    </label>
    <div class="grid grid-cols-2 gap-3">
      <label class="flex flex-col gap-1">
        <span class="text-admin-xs font-semibold uppercase tracking-wide">{labels.lineHeight}</span>
        <input
          type="text"
          name="blockLineHeight"
          value={values.lineHeight ?? ""}
          placeholder="1.5"
          data-block-field="lineHeight"
          oninput={(event) => update("lineHeight", event.currentTarget.value)}
          class={FIELD}
        />
        {#if errors.lineHeight}
          <span role="alert" class="text-destructive">{errors.lineHeight}</span>
        {/if}
      </label>
      <label class="flex flex-col gap-1">
        <span class="text-admin-xs font-semibold uppercase tracking-wide">{labels.letterSpacing}</span>
        <input
          type="text"
          name="blockLetterSpacing"
          value={values.letterSpacing ?? ""}
          placeholder="0em"
          data-block-field="letterSpacing"
          oninput={(event) => update("letterSpacing", event.currentTarget.value)}
          class={FIELD}
        />
        {#if errors.letterSpacing}
          <span role="alert" class="text-destructive">{errors.letterSpacing}</span>
        {/if}
      </label>
    </div>
  </div>
</div>
