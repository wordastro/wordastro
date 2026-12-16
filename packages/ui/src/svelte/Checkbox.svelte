<script lang="ts">
import type { Snippet } from "svelte"
import { cn } from "../lib/utils"

interface Props {
  id?: string
  name?: string
  value?: string
  checked?: boolean
  class?: string
  children?: Snippet
  onchange?: (event: Event) => void
  [key: string]: unknown
}

let {
  id = "",
  name,
  value,
  checked = $bindable(false),
  class: className = "",
  children,
  onchange,
  ...rest
}: Props = $props()
const inputName = $derived(name === undefined ? id : name)
// wa: 16px, 2px radius, 1e1e1e border, white background; checked 3858e9; focus white 2px + primary 4px
const baseWrapper =
  "peer relative appearance-none size-4 shrink-0 rounded-sm border border-wa-control bg-card text-admin-lg leading-wa-none text-wa-control outline-none transition-colors checked:border-primary checked:bg-primary focus-visible:shadow-wa-focus-checkbox disabled:cursor-not-allowed disabled:opacity-50 group-has-disabled/field:opacity-50 after:absolute after:-inset-x-3 after:-inset-y-2"

function handleChange(event: Event) {
  checked = (event.currentTarget as HTMLInputElement).checked
  onchange?.(event)
}
</script>

<label class="inline-flex items-center gap-2 cursor-pointer">
  <span class="relative inline-flex items-center justify-center">
    <input
      {id}
      name={inputName}
      {value}
      type="checkbox"
      checked={checked}
      onchange={handleChange}
      class={cn("flex size-4 items-center justify-center", baseWrapper, className)}
      {...rest}
    />
    <span
      data-slot="checkbox-indicator"
      class="[&>svg]:size-3.5 pointer-events-none absolute inset-0 grid place-content-center transition-opacity opacity-0 peer-checked:opacity-100 text-primary-foreground"
    >
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" class="size-3.5"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20 6L9 17l-5-5"/></svg>
    </span>
  </span>
  {@render children?.()}
</label>
