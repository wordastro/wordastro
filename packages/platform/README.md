# packages/platform

Platform adaptör arayüzleri ve iki uygulama: `node` ve `cloudflare`.
Çekirdek kod bu paketin arayüzlerini kullanır; platforma özel import yapmaz (`docs/02`).

## Girişler

```ts
import type { Platform } from "@wa/platform"
import { node } from "@wa/platform/node"
import { cloudflare } from "@wa/platform/cloudflare"
```

Her iki fabrika da bir `PlatformFactory` döner; uygulama `create()` ile açılır:

```ts
// node: libSQL + yerel disk/S3 + SQLite önbellek/kuyruk
const platform = await node({
  db: { url: "file:./data/wa.db" },
  storage: { kind: "local", dir: "./data/uploads" },
  cache: { kind: "sqlite" },
  rateLimit: { kind: "sqlite" },
  mail: { kind: "smtp" }, // EMAIL_SMTP_* ortam değişkenleri
  trustedProxyHeaders: ["x-forwarded-for"],
}).create()

// cloudflare: binding adları env'den çözülür
const cf = await cloudflare({
  db: "DB",
  storage: "MEDIA",
  cache: "CACHE",
  queue: "JOBS",
  email: "EMAIL",
  loader: "LOADER",
  images: true,
}).create(env)
```

## Arayüzler

`src/types/` altında her arayüz ayrı dosyadır: `Database`, `ObjectStorage`, `Cache`,
`Queue`, `Scheduler`, `Mailer`, `ImageTransformer`, `Realtime`, `Secrets`, `ClientIp`,
`RateLimiter` ve hepsini toplayan `Platform` (+ `features`).

Özellik bu profilde yoksa sistem çökmez: ilgili arayüz `PlatformFeatureError` fırlatır,
`features` bayrağı `false` olur (`images`, `realtime`, `mail`, `sandbox` gibi).

## Notlar

- `sharp` opsiyoneldir; kurulu değilse `features.images = false`.
- `Realtime` her iki profilde de yer tutucudur (`features.realtime = false`).
- `signedUploadUrl` disk profillerinde HMAC imzalı `/wa-api/media/upload/<token>` döner.
- Cron zamanlayıcıyı host sürer: `scheduler.tick(new Date())`; Cloudflare'de
  `runScheduled(event)` bunu sarar.
