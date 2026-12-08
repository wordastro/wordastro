# @wa/ui

Bejamas UI components for WordAstro admin, installed from the Bejamas Astro registry.

- `src/components/<name>/`: Bejamas `.astro` components, one folder per component.
- `src/index.ts`: barrel that re-exports every component.
- `src/styles/globals.css`: Tailwind imports plus `@wa/ui-preset/theme.css`.
- `src/svelte/`: thin Svelte 5 mirrors for editor islands; `Button.svelte` is the pattern.

Add components from `apps/web` so the registry writes here:

```sh
cd apps/web
bunx bejamas@latest add button
```

Run the Svelte mirror tests with `bunx vitest run --project ui`.
