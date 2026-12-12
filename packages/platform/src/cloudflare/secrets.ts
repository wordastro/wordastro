import { parseKeyList } from "../shared/keys.ts"
import type { Secrets } from "../types/secrets.ts"

export function createCloudflareSecrets(env: Record<string, unknown>): Secrets {
  const read = (name: string): string | undefined => {
    const value = env[name]
    return typeof value === "string" ? value : undefined
  }
  const keys = (): readonly string[] => parseKeyList(read("WA_ENCRYPTION_KEY"))

  return {
    async get(name: string): Promise<string | undefined> {
      return read(name)
    },
    async require(name: string): Promise<string> {
      const value = read(name)
      if (!value) throw new Error(`eksik binding/secret: ${name}`)
      return value
    },
    async encryptionKeys(): Promise<readonly string[]> {
      return keys()
    },
    async activeEncryptionKey(): Promise<string> {
      const active = keys()[0]
      if (!active) throw new Error("WA_ENCRYPTION_KEY tanımlı değil")
      return active
    },
  }
}
