# packages/mcp

Local stdio bridge (`@wa/mcp-bridge`) for the MCP endpoint at `/wa-api/mcp`. The server itself lives
in `@wa/core` (`services/mcp.ts`, `services/ai-tools.ts`) so tools are shared with the admin API.

```sh
bun packages/mcp/src/bridge.ts --url https://example.com --token wa_...
# or from the workspace:
bunx @wa/mcp-bridge --url https://example.com --token wa_...
```

It reads newline-delimited JSON-RPC requests on stdin, POSTs each to `/wa-api/mcp` with a Bearer API
token and writes the response lines to stdout. OAuth 2.1 for remote clients is still pending.
