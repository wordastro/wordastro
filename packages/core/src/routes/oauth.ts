import { zValidator } from "@hono/zod-validator"
import { Hono } from "hono"
import { z } from "zod"
import { authRateLimit } from "../auth/rate-limit.ts"
import type { AuthEnv } from "../auth/runtime.ts"
import type { fail } from "../responses.ts"
import {
  exchangeAuthorizationCode,
  OAuthError,
  pollDeviceToken,
  refreshOAuthTokens,
  registerClient,
  startDeviceAuthorization,
  type TokenResponse,
} from "../services/oauth.ts"
import { invalidInput } from "./service-context.ts"

const registrationSchema = z.object({
  client_name: z.string().max(120).optional(),
  redirect_uris: z.array(z.string().max(500)).min(1).max(5),
  scope: z.string().max(200).optional(),
  token_endpoint_auth_method: z.literal("none").optional(),
  grant_types: z.array(z.string()).optional(),
  response_types: z.array(z.string()).optional(),
})

const deviceSchema = z.object({
  client_id: z.string().min(1).max(100),
  scope: z.string().max(200).optional(),
})

// Token requests are form-encoded per OAuth, but JSON is accepted for simple clients/tests.
const tokenSchema = z.object({
  grant_type: z.string().min(1),
  client_id: z.string().min(1).max(100).optional(),
  code: z.string().max(500).optional(),
  redirect_uri: z.string().max(500).optional(),
  code_verifier: z.string().max(500).optional(),
  refresh_token: z.string().max(500).optional(),
  device_code: z.string().max(500).optional(),
})

function oauthFailure(c: Parameters<typeof fail>[0], error: OAuthError): Response {
  return c.json({ error: error.code, error_description: error.message }, error.status as 400)
}

/** Public OAuth 2.1 endpoints for MCP clients (docs/09 §4). */
export function oauthRoutes() {
  return new Hono<AuthEnv>()
    .post("/oauth/register", zValidator("json", registrationSchema, invalidInput), async (c) => {
      const limited = await authRateLimit(
        c,
        c.req.path,
        c.get("waAuth").platform.clientIp.from(c.req.raw.headers),
      )
      if (limited) return limited
      const input = c.req.valid("json")
      try {
        const client = await registerClient(c.get("waAuth").platform, {
          name: input.client_name,
          redirectUris: input.redirect_uris,
          scope: input.scope,
        })
        const grantTypes = [
          "authorization_code",
          "refresh_token",
          "urn:ietf:params:oauth:grant-type:device_code",
        ]
        return c.json(
          {
            client_id: client.clientId,
            client_name: client.name,
            redirect_uris: client.redirectUris,
            grant_types: grantTypes,
            response_types: ["code"],
            token_endpoint_auth_method: "none",
            scope: client.scopes.join(" "),
            client_id_issued_at: Math.floor(Date.parse(client.createdAt) / 1000),
          },
          201,
        )
      } catch (error) {
        if (error instanceof OAuthError) return oauthFailure(c, error)
        throw error
      }
    })
    .post("/oauth/device/code", zValidator("json", deviceSchema, invalidInput), async (c) => {
      const limited = await authRateLimit(
        c,
        c.req.path,
        c.get("waAuth").platform.clientIp.from(c.req.raw.headers),
      )
      if (limited) return limited
      const input = c.req.valid("json")
      const origin = new URL(c.req.url).origin
      try {
        const device = await startDeviceAuthorization(
          c.get("waAuth").platform,
          { clientId: input.client_id, scope: input.scope },
          `${origin}/wa-admin/oauth/device`,
        )
        return c.json({
          device_code: device.deviceCode,
          user_code: device.userCode,
          verification_uri: device.verificationUri,
          verification_uri_complete: device.verificationUriComplete,
          expires_in: device.expiresIn,
          interval: device.interval,
          scope: device.scope,
        })
      } catch (error) {
        if (error instanceof OAuthError) return oauthFailure(c, error)
        throw error
      }
    })
    .post(
      "/oauth/token",
      async (c, next) => {
        const contentType = c.req.header("content-type") ?? ""
        if (contentType.includes("application/x-www-form-urlencoded")) {
          // Normalize the form body to JSON so zValidator("json") validates both encodings.
          const form = new URLSearchParams(await c.req.raw.text())
          const body = JSON.stringify(Object.fromEntries([...form.entries()]))
          const headers = new Headers(c.req.raw.headers)
          headers.set("content-type", "application/json")
          c.req.raw = new Request(c.req.url, { method: "POST", headers, body })
        }
        await next()
      },
      zValidator("json", tokenSchema, (result, c) => {
        if (!result.success) {
          return c.json(
            { error: "invalid_request", error_description: "Invalid token request" },
            400,
          )
        }
      }),
      async (c) => {
        const limited = await authRateLimit(
          c,
          c.req.path,
          c.get("waAuth").platform.clientIp.from(c.req.raw.headers),
        )
        if (limited) return limited
        const input = c.req.valid("json")
        const platform = c.get("waAuth").platform
        try {
          let tokens: TokenResponse
          if (input.grant_type === "authorization_code") {
            tokens = await exchangeAuthorizationCode(platform, {
              code: input.code ?? "",
              clientId: input.client_id ?? "",
              redirectUri: input.redirect_uri ?? "",
              codeVerifier: input.code_verifier ?? "",
            })
          } else if (input.grant_type === "refresh_token") {
            tokens = await refreshOAuthTokens(platform, {
              refreshToken: input.refresh_token ?? "",
              clientId: input.client_id ?? "",
            })
          } else if (input.grant_type === "urn:ietf:params:oauth:grant-type:device_code") {
            tokens = await pollDeviceToken(platform, {
              clientId: input.client_id ?? "",
              deviceCode: input.device_code ?? "",
            })
          } else {
            throw new OAuthError("unsupported_grant_type", "Unsupported grant_type")
          }
          c.header("Cache-Control", "no-store")
          return c.json(tokens)
        } catch (error) {
          if (error instanceof OAuthError) return oauthFailure(c, error)
          throw error
        }
      },
    )
}
