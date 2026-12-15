<script lang="ts">
import { onMount } from "svelte"
import { blockPreview, styleTokens } from "./store"

const VAR_NAMES: Record<string, string[]> = {
  surface: ["--color-surface"],
  contrast: ["--color-contrast"],
  primary: ["--primary"],
  background: ["--background"],
  foreground: ["--foreground"],
  card: ["--card"],
  muted: ["--muted"],
  border: ["--border"],
  accent1: ["--color-accent-1"],
  accent2: ["--color-accent-2"],
  accent3: ["--color-accent-3"],
  accent4: ["--color-accent-4"],
  accent5: ["--color-accent-5"],
  accent6: ["--color-accent-6"],
  fontHeading: ["--wa-font-heading", "--font-heading"],
  fontBody: ["--wa-font-body", "--font-sans"],
  radius: ["--radius-wa", "--radius"],
  contentWidth: ["--container-content"],
  wideWidth: ["--container-wide"],
  blockSpacing: ["--wa-block-spacing"],
  backgroundImage: ["--wa-site-background-image"],
  backgroundGradient: ["--wa-site-background-gradient"],
}
const SIZES: Record<string, string> = {
  S: "0.875rem",
  M: "1rem",
  L: "1.25rem",
  XL: "1.5rem",
  XXL: "2rem",
}

let frame = $state<HTMLIFrameElement | null>(null)

function applyTokens(values: Record<string, string>) {
  const doc = frame?.contentDocument
  const root = doc?.documentElement
  if (!root) return
  for (const [key, value] of Object.entries(values)) {
    const names = VAR_NAMES[key] ?? []
    if (names.length === 0) continue
    const raw = value.trim()
    const css = key === "backgroundImage" && raw ? `url("${raw}")` : raw
    for (const name of names) {
      if (css) root.style.setProperty(name, css)
      else root.style.removeProperty(name)
    }
  }
}

function applyBlock(state = blockPreview.get()) {
  const doc = frame?.contentDocument
  if (!doc || !state) return
  const selector = `[data-wa-type="${state.type}"]`
  const style = state.style
  const fontFamily =
    style.font === "serif"
      ? "Georgia, serif"
      : style.font === "mono"
        ? "ui-monospace, monospace"
        : ""
  doc.querySelectorAll<HTMLElement>(selector).forEach((node) => {
    node.style.color = style.color ?? ""
    node.style.fontFamily = fontFamily
    node.style.fontSize = SIZES[style.fontSize ?? ""] ?? ""
    node.style.fontStyle =
      style.appearance && style.appearance !== "default" ? style.appearance : ""
    node.style.lineHeight = style.lineHeight ?? ""
    node.style.letterSpacing = style.letterSpacing ?? ""
  })
}

function applyAll() {
  applyTokens(styleTokens.get())
  applyBlock()
}

onMount(() => {
  const unsubTokens = styleTokens.subscribe((values) => applyTokens(values))
  const unsubBlock = blockPreview.subscribe((state) => applyBlock(state))
  return () => {
    unsubTokens()
    unsubBlock()
  }
})
</script>

<iframe
  bind:this={frame}
  src="/"
  title="Site preview"
  class="h-full w-full bg-card"
  data-style-preview
  onload={applyAll}
></iframe>
