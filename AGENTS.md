<!-- hono-cli:start -->
## Hono CLI

- Verify changes with Hono CLI instead of a browser or curl: `bunx hono request <path>`, `bunx hono batch -` for flows. Run `bunx hono --help` first.
<!-- hono-cli:end -->

## WordAstro + Hono CLI

- API code lives in `packages/api`; run commands there: `bunx hono ...`.
- Do not start a dev server. Exercise the API with `bunx hono request` and `bunx hono batch tests/batch/<resource>.jsonl`.
- For every API change: update the matching JSONL file and pass both the default bindings mode and `--no-bindings` with `failed: 0`.
- Before finishing: every `changed` line from `bunx hono diff --base main` must be intentional.
- Do not call `c.req.json()`; read bodies and queries through `zValidator`.
- Never use `pkill` or `killall`.
- Site and admin (Astro) pages are covered by `e2e` tests (docs/19): `bun run test:e2e`.
- CI runs locally via `bun run ci`; the `.githooks/pre-push` hook runs it before every push (skip with `SKIP_CI=1`).

## Component modularity (README rule 10, docs/17 §2)

- Never put a whole admin screen in one large `.astro` page. Pages under `apps/web/src/pages/wa-admin` only load data and compose imported components; a page over ~200 lines or with multiple responsibilities must be split.
- Put screen parts in a folder under `apps/web/src/components/admin/<screen>/` (e.g. `styles/`, `patterns/`, `templates/`, `identity/`): sidebar, header, toolbar, cards/grid, forms, server handlers, data modules. Import the smallest reusable piece; do not duplicate markup across screens.
- Client state and interactive controls belong in Svelte 5 islands (`client:only="svelte"` when early clicks matter), using **Nanostores** (`nanostores`, `@nanostores/persistent`) for shared state; keep static markup in Bejamas/Astro components. Avoid growing inline vanilla `<script>` blocks in Astro pages.
- Check every new or edited screen: `wc -l` each page/component, keep files near ~200 lines, and run `bun run --cwd apps/web check`, `node scripts/check-admin-ui.mjs ...`, and the related `e2e/browser` spec.

- Do not write new vanilla DOM logic (`querySelector`, `addEventListener`, `createElement`, `classList`) inside Astro `<script>` blocks for admin screens. Interactive UI must be a Svelte 5 island using runes (`$state`, `$effect`, `bind:value`, `onclick`) and Nanostores for shared state; Bejamas `@data-slot` wrappers (e.g. `@wa/ui/svelte/dialog/Dialog.svelte`) replace manual dialog DOM code. Avoid hardcoded English strings in components; pass through `createI18n`/`t`.
