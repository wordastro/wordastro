import { parseKeyList } from "../shared/keys.ts"
import type { Secrets } from "../types/secrets.ts"

export interface NodeSecretsOptions {
  env?: Record<string, string | undefined>
}

export function createNodeSecrets(options: NodeSecretsOptions = {}): Secrets {
  const env = options.env ?? process.env
  const keys = (): readonly string[] => parseKeyList(env.WA_ENCRYPTION_KEY)

  return {
    async get(name: string): Promise<string | undefined> {
      return env[name]
    },
    async require(name: string): Promise<string> {
      const value = env[name]
      if (!value) throw new Error(`missing environment variable: ${name}`)
      return value
    },
    async encryptionKeys(): Promise<readonly string[]> {
      return keys()
    },
    async activeEncryptionKey(): Promise<string> {
      const active = keys()[0]
      if (!active) throw new Error("WA_ENCRYPTION_KEY is not set")
      return active
    },
  }
}
