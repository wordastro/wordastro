// Lets `tsc` type-check .ts files that import components; the Svelte compiler checks the components.
declare module "*.svelte" {
  import type { Component } from "svelte"

  // biome-ignore lint/suspicious/noExplicitAny: props are checked by the Svelte compiler, not tsc
  const component: Component<any>
  export default component
}
