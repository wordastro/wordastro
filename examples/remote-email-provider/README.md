# Remote email provider example

A dependency-free Cloudflare Worker implementing the `email@1` `send` operation over
the remote provider protocol.

## Request

`POST /send` with the contract input as JSON. Every request carries:

- `X-WA-Signature: t=<unix>,v1=<hex>` (HMAC-SHA256 over `<unix>.<body>`)
- `X-WA-Idempotency-Key: <key>`
- `X-WA-Callback-Token: <token>` (optional scoped callback token)

The worker rejects timestamps outside a 300 second window, invalid signatures and
invalid input. Successful sends return `{ "id": "remote-<uuid>" }`. A verified request
with `X-WA-Conformance: 1` validates input and returns `{ "id": "conformance-<uuid>" }`
without sending mail or calling back.

## Configuration

Set the shared secret and the callback URL as worker secrets or vars:

- `WA_PROVIDER_SECRET`: shared HMAC secret (required)
- `WA_CALLBACK_URL`: core callback route, for example
  `https://example.com/wa-api/providers/callback` (optional)

When `WA_CALLBACK_URL` and `X-WA-Callback-Token` are present, the worker posts
`{ "action": "log", "data": { "to": ..., "subject": ... } }` to the callback URL
with `Authorization: Bearer <token>` using `ctx.waitUntil`.

## Same account

When the provider runs on the same Cloudflare account as the WordAstro site Worker,
add `"compatibility_flags": ["global_fetch_strictly_public"]` to the site Worker's
wrangler config as well. Without it, calls between same-account `workers.dev` Workers
return 404 in both directions.

## Deploy

```sh
cd examples/remote-email-provider
wrangler deploy
```

Then register it from the admin API:

```http
POST /wa-api/providers/remote
{ "pluginId": "acme-mail", "contract": "email@1",
  "endpoint": "https://wordastro-test-remote.<account>.workers.dev",
  "secretRef": "ACME_PROVIDER_SECRET" }
```

The registration opens a changeset; merging it runs the `email@1` conformance
cases before the provider becomes available.
