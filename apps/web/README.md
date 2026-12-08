# @wa/web

Astro app for the WordAstro site, `/wa-admin` screens and the `/wa-api` Hono mount.

- `src/pages/wa-admin/_ui.astro`: component showcase (every installed `@wa/ui` component).
- `src/layouts/Layout.astro`: imports `@wa/ui/globals.css` and the Astro font.
- Components come from `@wa/ui` (Bejamas registry); icons from `@wa/icons/astro`.

```sh
bun --filter @wa/web dev
bun --filter @wa/web build
```
