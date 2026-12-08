---
name: wordastro-testing
description: How to write tests in WordAstro (unit, contract, core/api/race integration on SQLite + D1, Svelte 5 component tests for ui/admin, Hono CLI batch JSONL, `e2e` agentic web tests, visual parity against a local reference app). Use when adding or changing code and deciding where its test goes, how to write it and which command proves it.
---

# WordAstro testing

Strategy source: `docs/19-test-stratejisi.md`. Runner: Vitest for everything except browser flows (`e2e`), visual parity (`scripts/parity/capture.mjs`) and API acceptance (`hono batch`). Package manager: Bun (`bun run …`, `bunx …`).

## 1. Pick the layer

| What you changed | Test | Where | Tooling |
|---|---|---|---|
| Pure logic in `packages/*` (slug, permalink, block attr schema, style compiler, hook ordering) | Unit | next to the file, `foo.test.ts` (`packages/**/src`) | Vitest `unit` project; pass `db`/secrets as parameters, never import `cloudflare:*` |
| A `@wa/platform` port, plugin hook contract, block schema contract | Contract | `integration-tests/contract/__tests__/` | shared suite every implementation (cloudflare, node) must pass |
| A service that touches the DB (content, revision, taxonomy, media, options, cache tags) | Core | `integration-tests/core/__tests__/` | `describeEachTarget()` from `integration-tests/helpers`: SQLite **and** D1 |
| A Hono route under `/wa-api` | API | `integration-tests/api/__tests__/<resource>.test.ts` | `app.request()` on the real app, both targets |
| Concurrency (same slug, `Idempotency-Key`, `If-Match` conflict, scheduled publish twice) | Race | `integration-tests/race/__tests__/` | `Promise.all`; exactly one winner |
| API acceptance per resource | Hono batch | `packages/api/tests/batch/<resource>.jsonl` | `bun run test:api:batch` (with bindings and `--no-bindings`) |
| Bejamas UI wrapper in `packages/ui` | Component | next to it, `Foo.test.ts` | Vitest `ui` project: jsdom + `@testing-library/svelte` (Svelte 5) |
| Admin screen / editor (`packages/admin`, `packages/editor`) | Component | next to it | Vitest `admin` project; fetch mocked at the HTTP boundary |
| Whole admin flow in a browser | E2E | `e2e/admin/*.e2e.ts` | `e2e` web target (`e2e.config.ts`); see the `e2e` skill |
| Admin screen must match the reference app | Parity | `e2e/parity/screens.json` | `bun run test:e2e:parity` |

Smallest layer that proves the behavior wins. Do not E2E what a unit test covers.

## 2. Integration rules (core, api, race)

- Same test body on two targets via `describeEachTarget(title, (open) => …)`. `open()` gives a fresh, empty DB per call. Never mock the database.
- Targets: `sqlite` (`node:sqlite`, temp file) and `d1` (Miniflare). A target that cannot start is skipped, not failed; `WA_TEST_TARGETS=sqlite` narrows the run.
- Seed through `integration-tests/helpers/fixtures.ts`, not raw SQL in the test.
- D1 limits apply to tests too: one statement < 100 000 bytes, bulk writes in batches of 100 (docs/02 §5).
- Time and randomness come from the runtime context; fake them there, not with global timers.
- "Emits X" is asserted on the hook/queue row, not on log output.
- Response envelope: assert `success` and `error.code`, not the message text.

## 3. Race tests

Fire the competing calls with `Promise.all`, then assert: exactly one succeeds, the loser gets the documented error (409 `If-Match`, duplicate slug, replayed `Idempotency-Key`), and the final DB state is consistent (one row, one revision bump).

## 4. Hono CLI batch (`packages/api/tests/batch/*.jsonl`)

- One file per resource (docs/13), format in docs/16 §5.3: `method`, `path`, `body`, `headers`, `expect`, `save`.
- Writes with cookies need `"headers":{"X-WA-Request":"1"}`; add a line that proves the 403 without it.
- Passwords and tokens are template variables (`{{devPassword}}`), never literal values.
- Done means `failed: 0` in both modes: `bun run test:api:batch` (default) or `sh scripts/hono-batch.sh no-bindings`.
- Do not start a dev server to try the API; use `bunx hono request` in `packages/api`. Never `pkill`/`killall`.

## 5. Component tests (Svelte 5)

- Query by role and accessible name (`getByRole`), not by class or test id.
- Use `userEvent`, not `fireEvent`.
- Test runes behavior through rendered output; do not import component internals.
- Data comes by props or stores (Nanostores); do not call the real API. Admin calls go through `hc<AppType>`; mock `fetch` at that boundary.
- `<WaListTable>`: test the controlled state (tabs, filters, sort, cursor pagination, bulk action), not internals.
- Styling contract is checked by `bun run check:admin-ui`, not by component tests: no raw hex/rgb, no `style=`, no `<style>`, no separate `.css` (only `global.css`), no `bg-[#…]`, no non-Bejamas UI library.

## 6. E2E web (`e2e`)

- Config: `e2e.config.ts` (app `http://localhost:4321`, `bun run dev`, model `opencodeConsole("go/deepseek-v4.1-flash")`).
- Admin tests declare `{ session: "admin" }`; the session comes from `e2e/admin/auth.setup.e2e.ts`. The account is `WA_USER` / `WA_PASS` from the environment only.
- A test for a screen that does not exist yet carries `skip: "Faz N: …"`; remove it in the phase that delivers the screen.
- Use labels and roles that match the reference app (the screens follow the admin labels, docs/06). `agent.act` only for goals a locator cannot express; check every goal with `expect` or `agent.assert`.
- No sleeps; wait on assertions. Commands and debugging: `e2e` skill.

## 7. Visual parity with the reference app

- `e2e/parity/screens.json` (tracked): `viewport`, `maxDiffRatio`, the `wa` login, and per screen `id`, `waPath` and `mask.wa` (dates, avatars, counters). Shared masks under `defaults.mask.wa`.
- `e2e/parity/reference.local.json` (gitignored): the reference login, plus per screen `id`, `refPath` and `mask.ref`. It must cover the same `id`s; `capture.mjs` stops with a clear error when it is missing.
- Mark dynamic WA regions with `data-parity-mask` instead of adding selectors.
- Credentials only from the environment: `REF_USER`, `REF_PASS`, `WA_USER`, `WA_PASS`. Never write them into a file, test, or command in docs.
- `bun run test:e2e:parity --reference-only` refreshes the reference screenshots (`e2e/parity/reference/`); full run writes `e2e/parity/.out/{actual,diff,report.json}` and fails above `maxDiffRatio`.

## 8. Conventions

- Test names state behavior: `rejects the second publish with a stale revision`.
- One behavior per test; arrange-act-assert; no logic in assertions.
- A bug fix starts with a failing test that reproduces it.
- `bun run verify` must be green before merge.
