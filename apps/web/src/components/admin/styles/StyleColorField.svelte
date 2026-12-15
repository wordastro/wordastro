<script lang="ts">
import { onMount } from "svelte"
import { setStyleToken, styleTokens } from "./store"

interface Props {
  name: string
  value?: string
  placeholder?: string
  class?: string
  token: string
  ariaLabel?: string
  pickerLabel?: string
  cssVar?: string
}

const hexOf = (input: string) => {
  const trimmed = input.trim()
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed.toLowerCase()
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`.toLowerCase()
  }
  return ""
}

let {
  name,
  value = "",
  placeholder = "",
  class: className = "",
  token,
  ariaLabel,
  pickerLabel,
  cssVar = "",
}: Props = $props()
let current = $state(value)
let picker = $state(hexOf(value))

const resolveVar = (name: string) => {
  if (!name.startsWith("--") || typeof document === "undefined") return ""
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

onMount(() => {
  const existing = styleTokens.get()[token]
  if (existing !== undefined) current = existing
  else setStyleToken(token, value)
  if (!hexOf(value) && cssVar) {
    const computed = resolveVar(cssVar)
    if (computed) picker = computed
  }
  return styleTokens.subscribe((all) => {
    const next = all[token]
    if (next === undefined) return
    if (next !== current) {
      current = next
      const hex = hexOf(next)
      if (hex) picker = hex
    }
  })
})

function onTextInput(event: Event) {
  current = (event.currentTarget as HTMLInputElement).value
  setStyleToken(token, current)
  const hex = hexOf(current)
  if (hex) picker = hex
}

function onPickerInput(event: Event) {
  picker = (event.currentTarget as HTMLInputElement).value
  current = picker
  setStyleToken(token, picker)
}
</script>

<div class="flex items-center gap-2" data-color-field data-color-var={cssVar || undefined}>
  <input
    type="color"
    value={picker || undefined}
    aria-label={pickerLabel ?? ariaLabel ?? name}
    data-color-picker
    oninput={onPickerInput}
    class="size-9 shrink-0 cursor-pointer rounded-xs border border-input bg-card p-1 focus-visible:shadow-wa-focus"
  />
  <input
    {name}
    value={current}
    {placeholder}
    aria-label={ariaLabel ?? pickerLabel}
    data-style-token={token}
    class={className}
    oninput={onTextInput}
  />
</div>
