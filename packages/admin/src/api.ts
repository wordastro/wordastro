import type { AppType } from "@wa/core"
import { hc } from "hono/client"

/** Headers every admin island call carries; core rejects cookie writes without `X-WA-Request`. */
export const API_HEADERS = { "X-WA-Request": "1" } as const

/** Typed admin RPC client for Svelte islands (docs/13 §6); same-origin cookies are sent. */
export function createApiClient(base = "/wa-api", fetchImpl?: typeof fetch) {
  return hc<AppType>(base, {
    headers: { ...API_HEADERS },
    init: { credentials: "include" },
    ...(fetchImpl ? { fetch: fetchImpl } : {}),
  })
}

export const api = createApiClient()
