# @wa/cli

Small `wa` CLI for template components (docs/21 §10).

- `wa component push <file.astro>` compiles the file with `@wa/component-template/compile`, builds
  Svelte islands with `svelte/compiler` + `rolldown`, and uploads the versioned document and assets
  to `POST /wa-api/components`.
- `wa dev --live [dir]` watches `.astro` files and pushes each changed file.
- `--url` / `WA_URL` select the site, `--token` / `WA_TOKEN` supply an API token with the
  `appearance` scope (includes `components:push`).
