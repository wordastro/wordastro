# @wa/component-template

Template components: a restricted `.astro` file becomes a JSON template document at push time and
is rendered by an interpreter at request time. No code runs at render time, so it works the same on
Cloudflare Workers (Free and Paid) and Node.

- `@wa/component-template/compile` (Node or browser): `compileTemplate(source)` parses with
  `@astrojs/compiler-rs` and returns `{ ok: true, doc }` or `{ ok: false, needsDeploy, errors }`
  with `{ line, column, message }` for every problem.
- `@wa/component-template` (runtime-safe): `parseTemplateDocument(input)` re-validates a document
  (Zod, size and depth limits) and `renderTemplate(doc, props, slots, resolve?)` renders it.

Allowed subset: frontmatter with `interface Props`, type imports, default imports of `.astro` /
`.svelte` components and `const { a = 1 } = Astro.props`; expressions with props, literals, `?:`,
`&&`, `||`, `??`, `!`, comparisons, `+`, template literals, `.map((x, i) => …)` and `.length`.
`<style>`, `set:html`, event handler attributes, spreads and calls are rejected.

The renderer escapes all text and attributes, filters URL attributes with `isSafeHref`, drops
`on*` and `srcdoc`, caps `.map` iterations and nesting, and renders unknown components as empty.
Islands (`client:*`) and `<script>` are recorded as asset refs; building them is a later step.
