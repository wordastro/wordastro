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
}

let {
  name,
  value = "",
  placeholder = "",
  class: className = "",
  token,
  ariaLabel,
}: Props = $props()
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
</script>

<input
  {name}
  value={current}
  {placeholder}
  aria-label={ariaLabel}
  data-style-token={token}
  class={className}
  oninput={onInput}
/>
