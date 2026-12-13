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
