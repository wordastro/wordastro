# @wa/db

Drizzle schema, migrations, migration runner and seed for WordAstro. The source of truth for
tables is `docs/03-veri-modeli.md`.

## Layout

- `src/schema/` — one file per table group, re-exported from `src/schema/index.ts`.
- `migrations/` — Drizzle-generated SQL (`0000_*.sql`) plus hand-written files for expression
  indexes and FTS5 tables that Drizzle cannot express.
- `src/migrations/index.ts` — generated Worker-safe module that inlines every SQL file as a string.
- `src/migrate.ts` — `migrate(db)` applies pending files in order through `Database.exec` and
  records them in `_wa_migrations`. It uses no driver-specific migrator, so node SQLite, libSQL
  and D1 share the same path.
- `src/seed.ts` — `seed(db, data)` validates the `docs/03` §12 shape with Zod and inserts
  collections, fields, taxonomies, terms, entries and options.
- `seeds/example.json` — one `posts` collection with a published "Hello world" entry.

## Commands

```sh
bun run db:generate        # drizzle-kit generate + rebuild src/migrations/index.ts
bun run db:build-index     # rebuild only the generated index
```

Run them from `packages/db` (or with `bun --filter @wa/db`). After adding a hand-written `.sql`
file, run `db:build-index`; `src/migrations/index.test.ts` fails when the index is stale.

## Notes

- Better Auth's own `user`, `session`, `account` and `verification` tables are intentionally not
  here yet; only the WordAstro-specific auth tables are defined. The auth roadmap item adds them.
- PostgreSQL is optional in the roadmap and is not implemented. The schema is `sqlite-core` only.
