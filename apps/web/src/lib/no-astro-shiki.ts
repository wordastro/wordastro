// Astro's built-in Shiki highlighter is unused: `markdownConfig` sets `syntaxHighlight: false`
// and `rehypeWaShiki` highlights with `shiki/core` and the JavaScript regex engine. Aliasing the
// helper keeps Astro's full Shiki/Oniguruma bundle out of the Workers output.
export function createShikiHighlighter(): never {
  throw new Error("Astro's Shiki highlighter is disabled; use rehypeWaShiki")
}
