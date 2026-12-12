import type { ClientIp } from "../types/client-ip.ts"

export interface NodeClientIpOptions {
  trustedProxyHeaders?: string[]
}

/** Yalnız güvenilen proxy başlıkları okunur; ilk değer (soldaki istemci) alınır. */
export function createNodeClientIp(options: NodeClientIpOptions = {}): ClientIp {
  const trusted = (options.trustedProxyHeaders ?? []).map((name) => name.toLowerCase())
  return {
    from(headers: Headers): string | null {
      for (const name of trusted) {
        const value = headers.get(name)
        if (!value) continue
        const first = value.split(",")[0]?.trim()
        if (first) return first
      }
      return null
    },
  }
}
