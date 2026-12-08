// tokens.json -> src/theme.css (Tailwind 4). Node only, no dependencies.
import { readFileSync, writeFileSync } from "node:fs"

const here = new URL(".", import.meta.url)
const tokens = JSON.parse(readFileSync(new URL("src/tokens.json", here), "utf8"))
const out = new URL("src/theme.css", here)

const root = []
const themeInline = []
const theme = []

for (const [name, token] of Object.entries(tokens.colors)) {
  root.push(`  --${name}: ${token.value};`)
  themeInline.push(`  --color-${name}: var(--${name});`)
}

for (const [name, token] of Object.entries(tokens.typography)) {
  const line = token.lineHeight ? `  --${name}--line-height: ${token.lineHeight};` : ""
  if (name === "font-sans" || name === "font-mono" || name.startsWith("font-weight-")) {
    theme.push(`  --${name}: ${token.value};`)
  } else if (name.startsWith("leading-")) {
    theme.push(`  --${name}: ${token.value};`)
  } else if (name.startsWith("text-")) {
    theme.push(`  --${name}: ${token.value};`)
    if (line) theme.push(line.trimEnd())
  }
}

for (const [name, token] of Object.entries(tokens.radius)) {
  root.push(`  --${name}: ${token.value};`)
  if (name !== "radius")
    themeInline.push(`  --radius-${name.replace(/^radius-/, "")}: var(--${name});`)
}
for (const [name, token] of Object.entries(tokens.shadows)) {
  root.push(`  --${name}: ${token.value};`)
  themeInline.push(`  --${name}: var(--${name});`)
}
for (const [name, token] of Object.entries(tokens.breakpoints)) {
  theme.push(`  --${name}: ${token.value};`)
}

const componentCss = `
/* Drawer and sticky-surface rules moved out of component <style> blocks. */
[data-slot="drawer-backdrop"] {
  transition: opacity 250ms ease;
}

[data-slot="drawer-backdrop"][data-starting-style],
[data-slot="drawer-backdrop"][data-ending-style] {
  opacity: 0;
}

[data-slot="drawer-backdrop"][data-nonmodal] {
  pointer-events: none;
  background: transparent;
}

[data-slot="drawer-body"] {
  scrollbar-color: var(--border) transparent;
  scrollbar-width: thin;
}

[data-slot="drawer-popup"] {
  position: fixed;
  z-index: 51;
  transition: transform 250ms ease;
  max-width: 100vw;
  max-height: 100dvh;
}

[data-slot="drawer-popup"][data-swipe-direction="right"] {
  inset-block: 0;
  right: 0;
  width: 340px;
  border-radius: var(--radius-2xl, 16px) 0 0 var(--radius-2xl, 16px);
  transform: translateX(calc(var(--drawer-snap-point-offset, 0px) + var(--drawer-swipe-movement-x, 0px)));
}

[data-slot="drawer-popup"][data-swipe-direction="left"] {
  inset-block: 0;
  left: 0;
  width: 340px;
  border-radius: 0 var(--radius-2xl, 16px) var(--radius-2xl, 16px) 0;
  transform: translateX(calc(var(--drawer-snap-point-offset, 0px) + var(--drawer-swipe-movement-x, 0px)));
}

[data-slot="drawer-popup"][data-swipe-direction="down"] {
  inset-inline: 0;
  bottom: 0;
  width: 100%;
  max-height: 80dvh;
  padding-top: 8px;
  border-radius: var(--radius-2xl, 16px) var(--radius-2xl, 16px) 0 0;
  transform: translateY(calc(var(--drawer-snap-point-offset, 0px) + var(--drawer-swipe-movement-y, 0px)));
}

[data-slot="drawer-popup"][data-swipe-direction="right"][data-starting-style],
[data-slot="drawer-popup"][data-swipe-direction="right"][data-ending-style] {
  transform: translateX(100%);
}

[data-slot="drawer-popup"][data-swipe-direction="left"][data-starting-style],
[data-slot="drawer-popup"][data-swipe-direction="left"][data-ending-style] {
  transform: translateX(-100%);
}

[data-slot="drawer-popup"][data-swipe-direction="down"][data-starting-style],
[data-slot="drawer-popup"][data-swipe-direction="down"][data-ending-style] {
  transform: translateY(100%);
}

[data-slot="drawer-popup"][data-swiping] {
  transition: none;
}

[data-slot="drawer-handle"] {
  display: none;
}

[data-slot="drawer-popup"][data-swipe-direction="down"] > [data-slot="drawer-handle"] {
  display: block;
}

[data-slot="drawer-popup"][data-swipe-direction="down"] > [data-slot="drawer-header"] {
  align-self: center;
  width: 100%;
  max-width: 800px;
  text-align: center;
}

[data-slot="drawer-popup"][data-swipe-direction="down"] > [data-slot="drawer-body"] {
  flex: 0 1 auto;
  width: 100%;
}

[data-slot="drawer-popup"][data-swipe-direction="down"] > [data-slot="drawer-footer"] {
  align-self: center;
  max-width: 600px;
}

@media (prefers-reduced-motion: reduce) {
  [data-slot="drawer-popup"],
  [data-slot="drawer-backdrop"] {
    transition-duration: 0ms;
  }
}

@supports (animation-timeline: scroll()) {
  @keyframes show-line {
    from { opacity: 0 }
    to { opacity: 1 }
  }
  @keyframes stuck-shadow {
    from { box-shadow: none }
    to { box-shadow: var(--stuck-shadow) }
  }
  @keyframes stuck-backdrop {
    from { backdrop-filter: none }
  }
}
`

const css = `/* GENERATED, do not edit by hand. Source: packages/ui-preset/src/tokens.json, command: node packages/ui-preset/build-theme.mjs */
/* Reference app design tokens, see docs/17-design-system.md §3. */

@custom-variant dark (&:where(.dark, .dark *));

:root {
${root.join("\n")}
}

.dark {
}

@theme inline {
${themeInline.join("\n")}

  --radius-sm: var(--radius);
  --radius-md: var(--radius);
  --radius-lg: var(--radius);
  --radius-xl: calc(var(--radius) * 2);
}

@theme {
${theme.join("\n")}
}

@layer base {
  * {
    @apply border-border outline-ring/50;
  }
  body {
    @apply bg-background text-foreground font-sans text-admin;
  }
}
${componentCss}`

writeFileSync(out, css)
console.log("theme.css written")
