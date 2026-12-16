<script lang="ts">
import type { Snippet } from "svelte"
import { cn } from "../lib/utils"

interface Props {
  for?: string
  class?: string
  children?: Snippet
  [key: string]: unknown
}

let { for: htmlFor, class: className = "", children, ...rest }: Props = $props()
</script>

<label
  data-slot="label"
  for={htmlFor}
  class={cn(
    // wa: 14px/18.2, 600, 1d2327
    "flex items-center gap-2 text-admin-lg font-semibold text-wa-heading select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
    className,
  )}
  {...rest}
>
  {@render children?.()}
</label>
