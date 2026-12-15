<script lang="ts">
import { onMount } from "svelte"
import { blockPreview } from "./store"

type Variant = "paragraph" | "text" | "links" | "headings" | "captions" | "buttons"
interface Props {
  variant: Variant
  text: string
  initialStyle: Record<string, string>
}

let { variant, text, initialStyle }: Props = $props()
const SIZES: Record<string, string> = {
  S: "0.875rem",
  M: "1rem",
  L: "1.25rem",
  XL: "1.5rem",
  XXL: "2rem",
}
let preview = $state<Record<string, string>>({ ...initialStyle })

onMount(() =>
  blockPreview.subscribe((state) => {
    if (state) preview = { ...state.style }
  }),
)

const fontFamily = $derived(
  preview.font === "serif"
    ? "Georgia, serif"
    : preview.font === "mono"
      ? "ui-monospace, monospace"
      : "",
)
const fontSize = $derived(SIZES[preview.fontSize ?? ""] ?? "")
const fontStyle = $derived(
  preview.appearance && preview.appearance !== "default" ? preview.appearance : "",
)
</script>

{#if variant === "paragraph"}
  <p
    class="text-admin leading-relaxed"
    data-block-preview
    style:color={preview.color || undefined}
    style:font-family={fontFamily || undefined}
    style:font-size={fontSize || undefined}
    style:font-style={fontStyle || undefined}
    style:line-height={preview.lineHeight || undefined}
    style:letter-spacing={preview.letterSpacing || undefined}
  >{text}</p>
{:else if variant === "links"}
  <span
    class="text-admin-lg underline"
    data-block-preview
    style:color={preview.color || undefined}
    style:font-family={fontFamily || undefined}
    style:font-size={fontSize || undefined}
    style:font-style={fontStyle || undefined}
    style:line-height={preview.lineHeight || undefined}
    style:letter-spacing={preview.letterSpacing || undefined}
  >{text}</span>
{:else if variant === "headings"}
  <span
    class="font-serif text-3xl leading-tight font-bold"
    data-block-preview
    style:color={preview.color || undefined}
    style:font-family={fontFamily || undefined}
    style:font-size={fontSize || undefined}
    style:font-style={fontStyle || undefined}
    style:line-height={preview.lineHeight || undefined}
    style:letter-spacing={preview.letterSpacing || undefined}
  >{text}</span>
{:else if variant === "captions"}
  <span
    class="text-admin-xs text-wa-table-cell"
    data-block-preview
    style:color={preview.color || undefined}
    style:font-family={fontFamily || undefined}
    style:font-size={fontSize || undefined}
    style:font-style={fontStyle || undefined}
    style:line-height={preview.lineHeight || undefined}
    style:letter-spacing={preview.letterSpacing || undefined}
  >{text}</span>
{:else if variant === "buttons"}
  <span
    class="inline-flex h-10 items-center rounded-xs border border-wa-control px-4 text-admin"
    data-block-preview
    style:color={preview.color || undefined}
    style:font-family={fontFamily || undefined}
    style:font-size={fontSize || undefined}
    style:font-style={fontStyle || undefined}
    style:line-height={preview.lineHeight || undefined}
    style:letter-spacing={preview.letterSpacing || undefined}
  >{text}</span>
{:else}
  <span
    class="text-admin-lg"
    data-block-preview
    style:color={preview.color || undefined}
    style:font-family={fontFamily || undefined}
    style:font-size={fontSize || undefined}
    style:font-style={fontStyle || undefined}
    style:line-height={preview.lineHeight || undefined}
    style:letter-spacing={preview.letterSpacing || undefined}
  >{text}</span>
{/if}
