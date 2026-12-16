<script lang="ts">
import { cn } from "../lib/utils"

interface Props {
  class?: string
  type?: string
  size?: "sm" | "default" | "lg"
  value?: string
  [key: string]: unknown
}

let {
  class: className = "",
  type = "text",
  size = "default",
  value = $bindable(""),
  ...rest
}: Props = $props()
const base =
  "w-full min-w-0 rounded-md border border-input bg-card text-admin-lg leading-wa-normal text-wa-control shadow-wa-none transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-transparent focus-visible:shadow-wa-focus disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 file:inline-flex file:border-0 file:bg-transparent file:text-admin-lg file:font-medium"
</script>

<input
  {type}
  value={value ?? ""}
  data-slot="input"
  data-size={size}
  class={cn(
    base,
    "data-[size=sm]:h-8 data-[size=sm]:px-2 data-[size=default]:h-10 data-[size=default]:px-3 data-[size=lg]:h-10 data-[size=lg]:px-3",
    className,
  )}
  {...rest}
/>
