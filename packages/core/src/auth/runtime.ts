import type { Platform } from "@wa/platform"
import { createLazyApp } from "../lazy-app.ts"
import { type Auth, createAuth } from "./better-auth.ts"
import type { AuthState } from "./resolve.ts"

export interface AuthRuntime {
  platform: Platform
  siteUrl?: string
  /** Signing secret: `WA_AUTH_SECRET`, else the active `WA_ENCRYPTION_KEY`. */
  secret(): Promise<string>
  auth(): Promise<Auth>
}

export type AuthEnv = {
  Variables: {
    waAuth: AuthRuntime
    waAuthState: AuthState | null | undefined
  }
}

/** Secrets and the Better Auth instance are built on first use, never at import time. */
export function createAuthRuntime(platform: Platform, siteUrl?: string): AuthRuntime {
  const secret = createLazyApp(
    async () =>
      (await platform.secrets.get("WA_AUTH_SECRET")) ??
      (await platform.secrets.activeEncryptionKey()),
  )
  const auth = createLazyApp(async () => createAuth(platform, { secret: await secret(), siteUrl }))
  return { platform, siteUrl, secret, auth }
}
