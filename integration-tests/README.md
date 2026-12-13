# Integration tests

Strategy: [../docs/19-test-stratejisi.md](../docs/19-test-stratejisi.md). The runner is Vitest (`contract`, `core`, `api` and `race` projects in `vitest.config.ts`); run `bun run test:integration`.

| Folder      | What                                                                                            | Target            |
| ----------- | ----------------------------------------------------------------------------------------------- | ----------------- |
| `api/`      | Hono app without a server (`app.request()`), one file per resource (`__tests__/<name>.test.ts`) | D1 **and** SQLite |
| `core/`     | Service logic without HTTP: content, revisions, taxonomy, media, hook order, cache tags         | D1 **and** SQLite |
| `race/`     | Concurrent calls: same slug, same `Idempotency-Key`, `If-Match` conflicts — exactly one winner  | D1 **and** SQLite |
| `contract/` | Shared contract suites for platform ports (`@wa/platform`), plugin hooks and block schemas      | Vitest (Node)     |
| `helpers/`  | Target selector, temporary DB, seed helpers                                                     |                   |

## Dual target

Every `core`, `api` and `race` test uses `describeEachTarget()`; the same body runs on two targets:

```ts
await describeEachTarget("content service", (open) => {
  it("publishes a draft", async () => {
    const db = await open() // fresh, empty database per call
  })
})
```

- `sqlite`: `node:sqlite`, a temporary file under tmp; no extra dependency.
- `d1`: Miniflare's local D1. When `miniflare` is missing, that target's tests are **skipped** (not broken); install it with `bun add -d miniflare`.
- Selection: `WA_TEST_TARGETS=sqlite` (SQLite only), `WA_TEST_TARGETS=d1`, both by default.
- The database is never mocked. Seed data enters through `helpers/fixtures.ts`; tests do not write raw `INSERT`.

Unit tests live next to the file they test (`*.test.ts`), not here. A plugin's (`plugins/*`) own integration tests live in that plugin's `integration-tests/` folder.
