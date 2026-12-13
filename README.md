# WordAstro

An open-source CMS built with Hono and Astro on a modern TypeScript stack: Hono v5 + RPC, Astro + Svelte 5 + Nanostores, Tailwind 4 + Bejamas UI, SQLite/D1 + Drizzle, Zod, Better Auth, Lingui, Turborepo + Bun, Biome. Cloudflare-supported, not Cloudflare-dependent.

> Status: early. This repository currently holds the test infrastructure and tooling; the application packages are next.

[Turkish](README.tr.md)

## Requirements

- Bun 1.4.4 (`packageManager` in `package.json`)
- Node 22.12+ (`.nvmrc`)
- Chrome/Chromium only for e2e and visual parity runs

## Quick start

```sh
bun install
cp .env.example .env   # fill in what you need
bun run verify         # lint + admin UI gate + tests
```

## Docker

Same toolchain on any machine, no local Bun/Node needed:

```sh
docker build -t wordastro .
docker run --rm wordastro            # runs bun run verify
docker run --rm -it wordastro bash   # shell inside the image
```

## Scripts

| Command                    | What it does                                         |
| -------------------------- | ---------------------------------------------------- |
| `bun run ci`               | Local CI: lint, typecheck, API batch, verify, builds |
| `bun run verify`           | Lint, admin UI gate, all tests                       |
| `bun run test:unit`        | Unit and script tests                                |
| `bun run test:integration` | Contract, core (SQLite/D1), API, race tests          |
| `bun run test:e2e`         | Agentic browser tests (`e2e`)                        |
| `bun run test:e2e:parity`  | Screenshot parity against a local reference app      |
| `bun run test:api:batch`   | Hono CLI batch requests without a running server     |
| `bun run lint` / `format`  | Biome check / fix                                    |

## License

MIT, see [LICENSE](LICENSE).
