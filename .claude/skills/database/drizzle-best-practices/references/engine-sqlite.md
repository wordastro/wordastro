# Engine: SQLite (better-sqlite3, Cloudflare D1)

SQLite-specific types, drivers, and patterns in Drizzle ORM. Read this instead of
`engine-postgres.md` when the project uses `sqliteTable`, `drizzle-orm/d1`,
`drizzle-orm/better-sqlite3`, or `drizzle-orm/libsql`. The engine-agnostic references
(`query-*`, `types-*`, `advanced-*`, `relations-*`) still apply; wherever they show
`pgTable`, `jsonb`, `timestamp`, or `generatedAlwaysAsIdentity()`, substitute from the
mapping table below.

> **Sourcing.** Items marked ✅ were checked against orm.drizzle.team (v1 RC docs) on
> 2026-11-12. Items marked ⚠️ come from prior knowledge or Cloudflare/SQLite behaviour and
> were **not** re-verified; confirm against the linked page before relying on them.

## Postgres → SQLite mapping

| Postgres (other references) | SQLite |
|---|---|
| `pgTable` from `drizzle-orm/pg-core` | `sqliteTable` from `drizzle-orm/sqlite-core` |
| `integer().primaryKey().generatedAlwaysAsIdentity()` | `integer().primaryKey({ autoIncrement: true })` ✅ |
| `boolean()` | `integer({ mode: 'boolean' })` ✅ |
| `timestamp({ withTimezone: true })` | `integer({ mode: 'timestamp_ms' })` (Date) or plain `integer()` holding epoch ms ✅ |
| `jsonb().$type<T>()` | `text({ mode: 'json' }).$type<T>()` ✅ |
| `numeric({ precision, scale })` for money | `integer()` in minor units (no exact decimal type) |
| `pgEnum(...)` | `text({ enum: [...] })` — **type-level only**, add a `check()` for enforcement ✅ |
| `text().array()` | join table, or `text({ mode: 'json' }).$type<string[]>()` |
| `uuid().defaultRandom()` | `text().$defaultFn(() => crypto.randomUUID())` |
| `ilike` | `like` (ASCII case-insensitive by default) or `COLLATE NOCASE` ⚠️ |
| GIN / `tsvector` full-text | FTS5 virtual table via custom migration (below) |
| `db.transaction()` everywhere | better-sqlite3: yes. **D1: use `db.batch()`** (below) |
| error code `23505` | message / code `SQLITE_CONSTRAINT_UNIQUE` (driver-specific) ⚠️ |
| `.prepare('name')` | `.prepare()` — no statement name ⚠️ |

## Column types ✅

```typescript
import { sqliteTable, integer, text, real, blob, numeric } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

export const products = sqliteTable('products', {
  id: integer().primaryKey({ autoIncrement: true }),
  publicId: text('public_id').notNull(),
  priceMinor: integer('price_minor').notNull(),               // money: integer minor units
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  status: text({ enum: ['draft', 'active', 'archived'] }).notNull().default('draft'),
  customFields: text('custom_fields', { mode: 'json' }).$type<Record<string, unknown>>(),
  weightGrams: real('weight_grams'),
  createdAt: integer('created_at').notNull().$defaultFn(() => Date.now()), // epoch ms
});
```

- `integer` modes: `'number'` (default), `'boolean'`, `'timestamp'` (seconds → `Date`),
  `'timestamp_ms'` (milliseconds → `Date`).
- `text({ enum })` only narrows the TypeScript type; SQLite stores any string.
- **JSON goes in `text({ mode: 'json' })`, not `blob({ mode: 'json' })`.** The docs state
  SQLite JSON functions throw on BLOB arguments, so `json_extract` would not work.
- `blob` modes: `'buffer'`, `'bigint'`, `'json'`. `numeric` modes: `'number'`, `'bigint'`, `'string'`.
- SQL defaults are wrapped in parentheses: `.default(sql\`(CURRENT_TIMESTAMP)\`)`.
  `sql\`(unixepoch())\`` works in SQLite ≥ 3.38 ⚠️ but is not in the Drizzle docs; prefer
  `$defaultFn(() => Date.now())` when the app is the only writer.
- `$defaultFn` / `$onUpdate` run in JavaScript only; drizzle-kit ignores them, and raw-SQL
  writes bypass them.

### Incorrect

```typescript
// Wrong: Postgres column builders in a SQLite schema
import { pgTable, jsonb, timestamp } from 'drizzle-orm/pg-core';

// Wrong: JSON in a blob — json_extract() will throw
meta: blob({ mode: 'json' }),

// Wrong: money as real — binary floating point
price: real('price'),

// Wrong: relying on text({ enum }) to reject bad values
status: text({ enum: ['a', 'b'] }),   // 'zzz' is accepted by the database
```

## Indexes and constraints

```typescript
import { sqliteTable, integer, text, index, uniqueIndex, primaryKey, foreignKey, check } from 'drizzle-orm/sqlite-core';

export const orders = sqliteTable(
  'orders',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    publicId: text('public_id').notNull(),
    channelId: integer('channel_id').notNull().references(() => channels.id),
    state: text({ enum: ['placed', 'completed', 'cancelled'] }).notNull(),
    placedAt: integer('placed_at').notNull(),
  },
  (t) => [
    uniqueIndex('orders_public_id_uq').on(t.publicId),
    index('orders_channel_placed_idx').on(t.channelId, t.placedAt),
    index('orders_open_idx').on(t.placedAt).where(sql`${t.state} = 'placed'`), // partial ✅
    check('orders_state_ck', sql`${t.state} in ('placed','completed','cancelled')`),
  ],
);

// Composite primary key ✅
(t) => [primaryKey({ columns: [t.priceListId, t.variantId, t.minQty] })]

// Table-level foreign key ✅
(t) => [foreignKey({ columns: [t.parentId], foreignColumns: [t.id], name: 'parent_fk' })]
```

- `onDelete` / `onUpdate`: `.references(() => users.id, { onDelete: 'cascade' })` ⚠️
  (standard Drizzle API; not shown on the SQLite constraints page).
- **Foreign keys are off by default in SQLite.** Self-host must run
  `PRAGMA foreign_keys = ON` on every connection. D1 enforces them by default ⚠️.
- **Expression indexes** (e.g. on `json_extract(custom_fields, '$.x')`): not documented for
  the SQLite index builder. Write them in a custom migration (below) and do not expect
  drizzle-kit to track them.
- Cursor pagination needs a composite index matching the `ORDER BY`, e.g.
  `(channel_id, placed_at, id)` for `WHERE (placed_at, id) < (?, ?)`. SQLite supports row
  values in comparisons (≥ 3.15) ⚠️; write that predicate with `sql`.

## Drivers

### better-sqlite3 (Node, self-host) ✅

```typescript
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';

const sqlite = new Database(process.env.DB_FILE_NAME!);
sqlite.pragma('journal_mode = WAL');
sqlite.pragma('synchronous = NORMAL');
sqlite.pragma('foreign_keys = ON');
sqlite.pragma('busy_timeout = 5000');

export const db = drizzle({ client: sqlite });
```

The driver is synchronous under the hood ⚠️; Drizzle exposes `.all()`, `.get()`, `.run()`
that work with or without `await`. Keep `await` in shared code so the same call site also
works on D1.

### Cloudflare D1 (Workers) ✅

```typescript
import { drizzle } from 'drizzle-orm/d1';

export interface Env { DB: D1Database }

export default {
  async fetch(request: Request, env: Env) {
    const db = drizzle(env.DB);          // per request: the binding arrives with the request
    const rows = await db.select().from(users).all();
    return Response.json(rows);
  },
};
```

```jsonc
// wrangler.json
"d1_databases": [
  { "binding": "DB", "database_name": "…", "database_id": "…", "migrations_dir": "drizzle/migrations" }
]
```

Creating `drizzle(env.DB)` per request is correct on Workers (unlike the "create once at
module scope" rule for pooled Postgres drivers): the binding only exists inside the handler
and the wrapper is cheap.

### libSQL / Turso, bun:sqlite, node:sqlite ✅

`drizzle-orm/libsql` (`drizzle({ connection: { url, authToken } })`),
`drizzle-orm/bun-sqlite`, `drizzle-orm/node-sqlite`. Same schema and queries.

## Batch and transactions

### `db.batch()` — D1 and libSQL only ✅

```typescript
const [inserted, updated, rows] = await db.batch([
  db.insert(users).values({ id: 1, name: 'John' }).returning({ id: users.id }),
  db.update(users).set({ name: 'Dan' }).where(eq(users.id, 1)),
  db.select().from(users).where(eq(users.id, 1)),
]);
```

- Result is a typed tuple in statement order (`D1Result` for non-returning statements on D1).
- Accepts `select/insert/update/delete`, `db.query.*.findMany/findFirst`, and
  `db.all/get/values/run`.
- **better-sqlite3 has no `db.batch()`.** A dual-target codebase needs one helper that calls
  `db.batch(stmts)` on D1 and runs the same statements inside a transaction on better-sqlite3.
- Atomicity: the Drizzle page states rollback-on-failure for libSQL. For D1 it only mentions
  latency; D1's own docs say a batch is a transaction that rolls back entirely on any
  failure ⚠️ — confirm at developers.cloudflare.com/d1 before building on it.

### Transactions ✅ (better-sqlite3, libSQL)

```typescript
await db.transaction(async (tx) => {
  await tx.update(accounts).set({ … }).where(eq(accounts.id, 1));
  await tx.update(accounts).set({ … }).where(eq(accounts.id, 2));
}, { behavior: 'immediate' }); // 'deferred' | 'immediate' | 'exclusive'
```

- Use `behavior: 'immediate'` for write transactions so the write lock is taken up front
  instead of failing mid-transaction with `SQLITE_BUSY` ⚠️.
- **D1 has no interactive transactions** ⚠️ — `db.transaction()` is not usable there. The
  "read, decide in JS, then write" pattern from `query-error-handling.md` (explicit rollback
  after checking inventory) cannot run on D1.

### Conditional writes instead of read-then-write

Because a D1 batch cannot branch, put the condition in SQL and read the affected-row count:

```typescript
// Decrement only if enough stock; rows affected tells you whether you won.
const reserve = db
  .update(stockLevels)
  .set({ reserved: sql`${stockLevels.reserved} + ${qty}` })
  .where(and(
    eq(stockLevels.variantId, variantId),
    sql`${stockLevels.onHand} - ${stockLevels.reserved} >= ${qty}`,
  ));

// Later statements in the same batch guard on the first one's effect:
//   … WHERE EXISTS (SELECT 1 FROM reservations WHERE id = ${id} AND status = 'active')
```

`INSERT … SELECT … WHERE <condition>` has no query-builder form that covers every case;
write it with `db.run(sql\`…\`)` and interpolate values (they are parameterised).

### Incorrect

```typescript
// Wrong on D1: interactive transaction
await db.transaction(async (tx) => { … });

// Wrong: read, decide, write — races between the two round trips
const [lvl] = await db.select().from(stockLevels).where(eq(stockLevels.variantId, id));
if (lvl.onHand - lvl.reserved >= qty) await db.update(stockLevels).set({ … });

// Wrong: N round trips in a loop (each is a network hop on D1)
for (const id of ids) await db.select().from(products).where(eq(products.id, id));
// Right: one query
await db.select().from(products).where(inArray(products.id, ids));
```

SQLite limits bound parameters per statement (32766 by default in recent versions; D1's
limit is much lower ⚠️). Chunk large `inArray` lists and multi-row inserts.

## Migrations

```typescript
// drizzle.config.ts ✅
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'sqlite',
  schema: './src/schema/*.ts',
  out: './drizzle/migrations',
  // Only for drizzle-kit push/pull/studio against remote D1:
  // driver: 'd1-http',
  // dbCredentials: { accountId: '…', databaseId: '…', token: '…' },
});
```

- `drizzle-kit generate` writes SQL files. Apply them with
  `wrangler d1 migrations apply <db>` on D1 ⚠️ (wrangler reads `migrations_dir`) and with
  the driver migrator on self-host: `import { migrate } from 'drizzle-orm/better-sqlite3/migrator'` ⚠️.
- **v1 changed the migration folder layout** (per-migration folders, see
  `migrations-workflow.md`). Check that wrangler's flat-file expectation still matches what
  `drizzle-kit@rc` emits before choosing a version ⚠️.
- SQLite `ALTER TABLE` is limited: adding a column is cheap; changing a type, dropping a
  constraint, or altering a default makes drizzle-kit rebuild the table (create new, copy,
  drop, rename) ⚠️. Review generated SQL; prefer additive changes.

### Custom migrations ✅

```bash
drizzle-kit generate --custom --name=catalog-fts
```

Creates an empty migration for SQL the schema DSL cannot express.

## Full-text search (FTS5)

Drizzle has no FTS5 table builder. Create the virtual table in a custom migration and query
it with `sql` ⚠️:

```sql
-- drizzle/migrations/…_catalog-fts.sql
CREATE VIRTUAL TABLE catalog_fts USING fts5(
  name, sku, body,
  content='',                -- contentless: we manage rows ourselves
  tokenize='unicode61 remove_diacritics 2'
);
```

```typescript
const hits = await db.all<{ rowid: number }>(
  sql`SELECT rowid FROM catalog_fts WHERE catalog_fts MATCH ${query} ORDER BY rank LIMIT ${limit}`,
);
```

- Do not declare the FTS table with `sqliteTable`; drizzle-kit would try to manage it as a
  normal table. Keep it migration-only.
- Escape or quote user input before `MATCH`; FTS5 query syntax treats `"`, `*`, `-`, `:` as
  operators ⚠️.
- D1 supports FTS5 ⚠️. `remove_diacritics` does not fold Turkish dotless ı to i; normalise
  in application code at index and query time.

## JSON queries

```typescript
// Read a JSON field
sql<string>`json_extract(${products.customFields}, '$.warrantyMonths')`

// Filter (index it with an expression index in a custom migration if it is hot)
.where(sql`json_extract(${products.customFields}, '$.dealerCode') = ${code}`)
```

Anything filtered or joined often should be a real column, not a JSON path.

## Counts and types

`count(*)` returns a JavaScript number in SQLite drivers ⚠️ (the string-from-Postgres caveat
in `query-select-patterns.md` does not apply), but keeping `.mapWith(Number)` is harmless and
portable.

## Self-host operational notes ⚠️

- One writer at a time. Use a single write connection; a second read-only connection is fine
  in WAL mode.
- Keep read transactions short; long readers block WAL checkpoints (matters with Litestream).
- `PRAGMA optimize` on close or periodically; `ANALYZE` after bulk imports.
- Verify hot queries with `EXPLAIN QUERY PLAN`; fail tests on `SCAN <table>` for storefront
  paths.

## References

- https://orm.drizzle.team/docs/column-types/sqlite
- https://orm.drizzle.team/docs/get-started-sqlite
- https://orm.drizzle.team/docs/connect-cloudflare-d1
- https://orm.drizzle.team/docs/sqlite/batch-api
- https://orm.drizzle.team/docs/sqlite/transactions
- https://orm.drizzle.team/docs/sqlite/indexes-constraints
- https://orm.drizzle.team/docs/sqlite/drizzle-config-file
- https://orm.drizzle.team/docs/kit-custom-migrations
- https://developers.cloudflare.com/d1/ (batch atomicity, limits, migrations — not re-verified here)
- https://www.sqlite.org/fts5.html
