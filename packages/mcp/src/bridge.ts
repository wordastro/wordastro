// Local stdio bridge for the WordAstro MCP endpoint (docs/09 §4): reads JSON-RPC lines on stdin,
// posts each request to `/wa-api/mcp` with a Bearer API token and writes one response line.
import { createInterface } from "node:readline"

export interface BridgeOptions {
  url: string
  token: string
}

/** Accepts a site base URL or the full `/wa-api/mcp` endpoint. */
export function mcpEndpoint(url: string): string {
  const trimmed = url.replace(/\/+$/, "")
  return trimmed.endsWith("/wa-api/mcp") ? trimmed : `${trimmed}/wa-api/mcp`
}

export function parseBridgeArgs(argv: readonly string[]): BridgeOptions {
  let url = ""
  let token = ""
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === "--url") url = argv[++index] ?? ""
    else if (arg === "--token") token = argv[++index] ?? ""
    else if (arg?.startsWith("--url=")) url = arg.slice("--url=".length)
    else if (arg?.startsWith("--token=")) token = arg.slice("--token=".length)
  }
  if (!url || !token) {
    throw new Error("Usage: wa-mcp-bridge --url <site-url> --token <api-token>")
  }
  return { url: mcpEndpoint(url), token }
}

function errorReply(line: string, message: string): string {
  let id: string | number | null = null
  try {
    const parsed = JSON.parse(line) as { id?: string | number | null }
    if (typeof parsed.id === "string" || typeof parsed.id === "number") id = parsed.id
  } catch {
    // not JSON; leave id null
  }
  return JSON.stringify({ jsonrpc: "2.0", id, error: { code: -32000, message } })
}

export async function forwardLine(options: BridgeOptions, line: string): Promise<string | null> {
  let response: Response
  try {
    response = await fetch(options.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${options.token}`,
      },
      body: line,
    })
  } catch (error) {
    return errorReply(line, error instanceof Error ? error.message : "MCP request failed")
  }
  if (response.status === 202) return null
  const text = await response.text()
  if (!response.ok) return errorReply(line, text.slice(0, 500) || `HTTP ${response.status}`)
  return text.trim() || null
}

async function main() {
  const options = parseBridgeArgs(process.argv.slice(2))
  const reader = createInterface({ input: process.stdin, crlfDelay: Infinity })
  let pending: Promise<void> = Promise.resolve()
  reader.on("line", (raw) => {
    const line = raw.trim()
    if (!line) return
    pending = pending.then(async () => {
      const reply = await forwardLine(options, line)
      if (reply) process.stdout.write(`${reply}\n`)
    })
  })
  await new Promise<void>((resolve) => reader.on("close", () => resolve()))
  await pending
}

if (import.meta.main) {
  await main()
}
