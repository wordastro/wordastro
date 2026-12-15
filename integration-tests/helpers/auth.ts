// HTTP helpers for auth tests: sign up / sign in through Better Auth and carry the session cookie.

import { createApp } from "@wa/core"
import { migrate } from "@wa/db"
import { insertRows } from "./fixtures"
import { type TestPlatformOptions, testPlatform } from "./platform"
import type { TestDb } from "./targets"

export const SITE = "http://localhost"
export const PASSWORD = "correct-horse-battery"

export interface CallOptions {
  method?: string
  body?: unknown
  cookie?: string
  headers?: Record<string, string>
  /** Sent as `X-Forwarded-For`, the trusted proxy header of the test platform. */
  ip?: string
  /** Adds `X-WA-Request: 1`; on by default. */
  csrf?: boolean
}

export type TestApp = ReturnType<typeof createApp>

/** Migrated database + app; `mail` toggles the platform mail feature. */
export async function openAuthApp(db: TestDb, options: TestPlatformOptions = {}) {
  await migrate(db.database)
  const { platform, sent } = testPlatform(db, options)
  const app = createApp(platform, "node", { siteUrl: SITE })
  return { app, platform, sent }
}

export function call(app: TestApp, path: string, options: CallOptions = {}): Promise<Response> {
  const headers: Record<string, string> = { ...options.headers }
  if (options.body !== undefined) headers["content-type"] = "application/json"
  if (options.csrf !== false) headers["x-wa-request"] = "1"
  if (options.cookie) headers.cookie = options.cookie
  headers["x-forwarded-for"] = options.ip ?? "203.0.113.1"
  return Promise.resolve(
    app.request(`${SITE}${path}`, {
      method: options.method ?? (options.body === undefined ? "GET" : "POST"),
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    }),
  )
}

/** `name=value` of the session cookie, or null. */
export function sessionCookie(response: Response): string | null {
  const raw = response.headers.getSetCookie().find((value) => value.startsWith("wa.session="))
  return raw ? (raw.split(";")[0] ?? null) : null
}

/** Signs a user up and returns the session cookie. */
export async function signUp(app: TestApp, email: string, ip?: string): Promise<string> {
  const response = await call(app, "/wa-api/auth/sign-up/email", {
    body: { email, password: PASSWORD, name: email.split("@")[0] },
    ip,
  })
  const cookie = sessionCookie(response)
  if (response.status !== 200 || !cookie) {
    throw new Error(`sign-up failed: ${response.status} ${await response.text()}`)
  }
  return cookie
}

/** Opens registration with the given default role for the next sign-ups. */
export async function openRegistration(db: TestDb, role: string): Promise<void> {
  await insertRows(db, "options", [
    { key: "site:users_can_register", value: "true", autoload: 1 },
    { key: "site:default_role", value: JSON.stringify(role), autoload: 1 },
  ])
}

/** Marks an account disabled (docs/03 §10 `user.disabled`). */
export async function disableUser(db: TestDb, email: string): Promise<void> {
  await db.all("UPDATE user SET disabled = 1 WHERE email = ?", [email])
}

export async function json<T = Record<string, unknown>>(response: Response): Promise<T> {
  return (await response.json()) as T
}
