<script lang="ts">
import { cn } from "../lib/utils"

interface Props {
  class?: string
  value?: string
  [key: string]: unknown
}

let { class: className = "", value = $bindable(""), ...rest }: Props = $props()
const base =
  "flex field-sizing-content min-h-16 w-full rounded-md border border-input bg-card px-3 py-2 text-admin-lg leading-wa-textarea text-wa-control shadow-wa-none outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-transparent focus-visible:shadow-wa-focus disabled:cursor-not-allowed disabled:opacity-50"
</script>

<textarea data-slot="textarea" class={cn(base, className)} bind:value {...rest}></textarea>
