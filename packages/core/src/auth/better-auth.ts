import { account, session, user, verification } from "@wa/db/schema"
import type { Platform } from "@wa/platform"
import { betterAuth } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import { magicLink } from "better-auth/plugins/magic-link"
import { assertUserEnabled, roleBeforeCreate, settleFirstUser } from "./new-users.ts"

/** Header the app sets from the platform `ClientIp`; any client copy is dropped first. */
export const CLIENT_IP_HEADER = "x-wa-client-ip"

export interface AuthOptions {
  secret: string
  /** Public site URL; Better Auth infers it from the request when absent. */
  siteUrl?: string
}

/** Builds the single Better Auth instance (docs/04 §1). */
export function createAuth(platform: Platform, authOptions: AuthOptions) {
  return betterAuth({
    appName: "WordAstro",
    baseURL: authOptions.siteUrl,
    basePath: "/wa-api/auth",
    secret: authOptions.secret,
    database: drizzleAdapter(platform.db.client, {
      provider: "sqlite",
      schema: { user, session, account, verification },
    }),
    emailAndPassword: { enabled: true },
    // shortcut: `$P$` / `$wp$` hash migration lands with the importer (docs/14).
    user: {
      additionalFields: {
        role: { type: "string", input: false, defaultValue: "subscriber" },
        disabled: { type: "boolean", input: false, defaultValue: false },
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (data) => ({ data: { ...data, role: await roleBeforeCreate(platform) } }),
          after: async (created) => settleFirstUser(platform, created.id, created.role),
        },
      },
      session: {
        create: {
          before: async (data) => {
            await assertUserEnabled(platform, data.userId)
          },
        },
      },
    },
    // shortcut: sessions are read from the `session` table on every request; the short-lived
    // `Cache` copy and Security plugin `idle_minutes` / `remember_days` come with docs/11 security.
    // Limits run in the Hono layer on the platform RateLimiter (rate-limit.ts).
    rateLimit: { enabled: false },
    advanced: {
      cookiePrefix: "wa",
      cookies: { session_token: { name: "wa.session" } },
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax" },
      ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
    },
    plugins: [
      magicLink({
        expiresIn: 15 * 60,
        storeToken: "hashed",
        // shortcut: the link verifies on GET; the "Continue" click page that stops mail scanners
        // from consuming it is admin UI work (Phase 2).
        sendMagicLink: async ({ email, url }) => {
          await platform.mailer.send({
            to: email,
            subject: "Your sign-in link",
            text: `Use this link to sign in. It expires in 15 minutes.\n\n${url}`,
          })
        },
      }),
      // shortcut: passkey ships as the separate `@better-auth/passkey` package, not a config
      // switch; add it with its table when the profile screen (docs/04 §6) needs it.
    ],
  })
}

export type Auth = ReturnType<typeof createAuth>
