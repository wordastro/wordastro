# @wa/platform

Platform adapter interfaces and two implementations: `node` and `cloudflare`.
Core code uses this package's interfaces and never imports platform-specific modules (`docs/02`).

## Entry points

```ts
import { node } from "@wa/platform/node"
import { cloudflare } from "@wa/platform/cloudflare"
```

Both factories return a `PlatformFactory`; open the application with `create()`:

```ts
// node: libSQL + local disk/S3 + SQLite cache/queue
const factory = node({
  db: { url: "file:./data/wa.db" },
  storage: { kind: "local", dir: "./data/uploads" },
  cache: { kind: "sqlite" },
  mail: { kind: "smtp" }, // EMAIL_SMTP_* environment variables
  sandbox: "workerd",
})

// cloudflare: binding names resolve from env
const cf = cloudflare({ db: "DB", storage: "MEDIA", cache: "CACHE" })
```

## Interfaces

Each interface lives in its own file under `src/types/`: `Database`, `ObjectStorage`, `Cache`,
`Queue`, `Scheduler`, `Mailer`, `ImageTransformer`, `Realtime`, `Secrets`, `ClientIp`, `RateLimiter`.

When a feature is absent on a profile the system does not crash: the interface throws
`PlatformFeatureError`, and the matching `features` flag is `false` (`images`, `realtime`, `mail`, `sandbox`).

Notes:

- `sharp` is optional; without it `features.images = false`.
- `signedUploadUrl` returns an HMAC-signed `/wa-api/media/upload/<token>` on disk profiles.
- The host drives the cron scheduler with `scheduler.tick(new Date())`; on Cloudflare the
  `scheduled()` handler calls it.
