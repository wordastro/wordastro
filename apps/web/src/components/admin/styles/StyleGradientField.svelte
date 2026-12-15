<script lang="ts">
import { onMount } from "svelte"
import { GRADIENT_PRESETS } from "./data"
import { setStyleToken, styleTokens } from "./store"

interface Props {
  name: string
  value?: string
  placeholder?: string
  class?: string
  presetLabels: string[]
}

let { name, value = "", placeholder = "", class: className = "", presetLabels }: Props = $props()
const token = "backgroundGradient"
let current = $state(value)

onMount(() => {
  const existing = styleTokens.get()[token]
  if (existing !== undefined) current = existing
  else setStyleToken(token, value)
  return styleTokens.subscribe((all) => {
    const next = all[token]
    if (next !== undefined && next !== current) current = next
  })
})

function onInput(event: Event) {
  current = (event.currentTarget as HTMLInputElement).value
  setStyleToken(token, current)
}

function pick(preset: string) {
  current = preset
  setStyleToken(token, preset)
}
</script>

<input
  {name}
  value={current}
  {placeholder}
  data-style-token={token}
  class={className}
  oninput={onInput}
/>
<div class="flex flex-wrap gap-1.5">
  {#each GRADIENT_PRESETS as preset, index (preset)}
    <button
      type="button"
      data-gradient-preset={index}
      data-gradient-value={preset}
      aria-label={presetLabels[index] ?? `Gradient preset ${index + 1}`}
      onclick={() => pick(preset)}
      class="h-9 w-16 rounded-xs border border-wa-nav-tab bg-[image:var(--wa-gradient)] hover:border-primary focus-visible:shadow-wa-focus"
      style:--wa-gradient={preset}
    ></button>
  {/each}
</div>
