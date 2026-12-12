import type { ClientIp } from "../types/client-ip.ts"

/** Cloudflare `cf-connecting-ip` başlığı. */
export function createCloudflareClientIp(): ClientIp {
  return {
    from(headers: Headers): string | null {
      const value = headers.get("cf-connecting-ip")?.trim()
      return value ? value : null
    },
  }
}
