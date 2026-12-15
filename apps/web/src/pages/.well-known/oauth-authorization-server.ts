import { OAUTH_SCOPES } from "@wa/core"
import type { APIRoute } from "astro"

export const prerender = false

/** OAuth 2.1 Authorization Server Metadata (RFC 8414). */
export const GET: APIRoute = ({ url }) => {
  const origin = url.origin
  return Response.json(
    {
      issuer: origin,
      authorization_endpoint: `${origin}/wa-admin/oauth/authorize`,
      token_endpoint: `${origin}/wa-api/oauth/token`,
      registration_endpoint: `${origin}/wa-api/oauth/register`,
      device_authorization_endpoint: `${origin}/wa-api/oauth/device/code`,
      response_types_supported: ["code"],
      grant_types_supported: [
        "authorization_code",
        "refresh_token",
        "urn:ietf:params:oauth:grant-type:device_code",
      ],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      scopes_supported: OAUTH_SCOPES,
    },
    { headers: { "cache-control": "public, max-age=300" } },
  )
}
