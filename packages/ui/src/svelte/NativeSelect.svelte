<script lang="ts">
import type { Snippet } from "svelte"
import { cn } from "../lib/utils"

interface Props {
  id?: string
  name?: string
  value?: string
  size?: "sm" | "default" | "lg"
  class?: string
  children?: Snippet
  [key: string]: unknown
}

let {
  id,
  name,
  value = $bindable(""),
  size = "default",
  class: className = "",
  children,
  ...rest
}: Props = $props()
</script>

<div
  data-slot="native-select-wrapper"
  data-size={size}
  class={cn("group/native-select relative w-fit has-[select:disabled]:opacity-50", className)}
>
  <select
    data-slot="native-select"
    data-size={size}
    {id}
    {name}
    bind:value
    class={cn(
      "w-full min-w-0 appearance-none rounded-md border border-input bg-card ps-3 pe-6 text-admin-lg leading-wa-control-lg text-wa-control shadow-wa-none transition-colors outline-none select-none placeholder:text-muted-foreground selection:bg-primary selection:text-primary-foreground focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-transparent focus-visible:shadow-wa-focus disabled:pointer-events-none disabled:cursor-not-allowed",
      "data-[size=sm]:h-8 data-[size=sm]:ps-2 data-[size=default]:h-10 data-[size=lg]:h-10",
    )}
    {...rest}
  >
    {@render children?.()}
  </select>
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    class="text-muted-foreground top-1/2 end-2.5 size-4 -translate-y-1/2 pointer-events-none absolute select-none"
    aria-hidden="true"
    data-slot="native-select-icon"
  >
    <path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m6 9l6 6l6-6"></path>
  </svg>
</div>
