# WordAstro

Hono ve Astro ile yazılmış, modern bir TypeScript yığını üzerinde duran açık kaynak bir CMS: Hono v5 + RPC, Astro + Svelte 5 + Nanostores, Tailwind 4 + Bejamas UI, SQLite/D1 + Drizzle, Zod, Better Auth, Lingui, Turborepo + Bun, Biome. Cloudflare destekli, ama Cloudflare'e bağımlı değil.

> Durum: erken aşama. Repoda şimdilik test altyapısı ve araçlar var; uygulama paketleri sırada.

[English](README.md)

## Gereksinimler

- Bun 1.4.4 (`package.json` içindeki `packageManager`)
- Node 22.12+ (`.nvmrc`)
- Chrome/Chromium yalnız e2e ve görsel eşlik testleri için

## Hızlı başlangıç

```sh
bun install
cp .env.example .env   # gerekenleri doldur
bun run verify         # lint + admin UI kapısı + testler
```

## Docker

Her makinede aynı araç zinciri, yerelde Bun/Node gerekmez:

```sh
docker build -t wordastro .
docker run --rm wordastro            # bun run verify çalıştırır
docker run --rm -it wordastro bash   # imajın içinde kabuk
```

## Komutlar

| Komut                      | Ne yapar                                               |
| -------------------------- | ------------------------------------------------------ |
| `bun run verify`           | Lint, admin UI kapısı, tüm testler                     |
| `bun run test:unit`        | Unit ve script testleri                                |
| `bun run test:integration` | Contract, core (SQLite/D1), API, yarış testleri        |
| `bun run test:e2e`         | Ajanlı tarayıcı testleri (`e2e`)                       |
| `bun run test:e2e:parity`  | Yerel referans uygulamaya karşı ekran görüntüsü eşliği |
| `bun run test:api:batch`   | Sunucu açmadan Hono CLI toplu istekleri                |
| `bun run lint` / `format`  | Biome denetimi / düzeltme                              |

## Lisans

MIT, bkz. [LICENSE](LICENSE).
