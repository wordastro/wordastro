// Astro's Prism highlighter is unused: `markdownConfig` sets `syntaxHighlight: false`. Aliasing
// its entry keeps Prism and every language chunk out of the Workers output.
export function runHighlighterWithAstro(): never {
  throw new Error("Astro's Prism highlighter is disabled; use rehypeWaShiki")
}
