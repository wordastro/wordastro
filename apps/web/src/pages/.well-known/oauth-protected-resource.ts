import type { APIRoute } from "astro"

export const prerender = false

/** OAuth 2.0 Protected Resource Metadata (RFC 9728) for `/wa-api/mcp`. */
export const GET: APIRoute = ({ url }) =>
  Response.json(
    {
      resource: `${url.origin}/wa-api/mcp`,
      authorization_servers: [url.origin],
      bearer_methods_supported: ["header"],
      scopes_supported: ["full", "content", "media", "appearance", "settings", "mcp"],
    },
    { headers: { "cache-control": "public, max-age=300" } },
  )
