// Example remote `email@1` provider worker (docs/10 provider.md §3.2, §17).
// No dependencies: Web Crypto only so it runs on Cloudflare Workers and in tests.

export interface Env {
  WA_PROVIDER_SECRET: string
  WA_CALLBACK_URL?: string
}

interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void
}

const encoder = new TextEncoder()
const MAX_CLOCK_SKEW_SECONDS = 300

async function importKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  )
}

async function hmacSha256(secret: string, message: string): Promise<Uint8Array> {
  const signature = await crypto.subtle.sign(
    "HMAC",
    await importKey(secret),
    encoder.encode(message),
  )
  return new Uint8Array(signature)
}

function fromHex(value: string): Uint8Array | null {
  if (value.length === 0 || value.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(value)) return null
  const bytes = new Uint8Array(value.length / 2)
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16)
  }
  return bytes
}

function constantTimeEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false
  let difference = 0
  for (let index = 0; index < left.length; index += 1) {
    difference |= (left[index] ?? 0) ^ (right[index] ?? 0)
  }
  return difference === 0
}

function parseSignatureHeader(header: string): { timestamp: number; signature: string } | null {
  const parts = header.split(",")
  let timestamp: number | null = null
  let signature: string | null = null
  for (const part of parts) {
    const index = part.indexOf("=")
    if (index <= 0) return null
    const name = part.slice(0, index).trim()
    const value = part.slice(index + 1).trim()
    if (name === "t") {
      if (timestamp !== null || !/^\d+$/.test(value)) return null
      timestamp = Number(value)
    } else if (name === "v1") {
      if (signature !== null) return null
      signature = value
    } else {
      return null
    }
  }
  if (timestamp === null || signature === null || !Number.isFinite(timestamp)) return null
  return { timestamp, signature }
}

async function verifySignature(secret: string, header: string, body: string): Promise<boolean> {
  const parsed = parseSignatureHeader(header)
  if (!parsed) return false
  const now = Math.floor(Date.now() / 1000)
  if (Math.abs(now - parsed.timestamp) > MAX_CLOCK_SKEW_SECONDS) return false
  const expected = await hmacSha256(secret, `${parsed.timestamp}.${body}`)
  const provided = fromHex(parsed.signature)
  return Boolean(provided && constantTimeEqual(expected, provided))
}

interface MailAddress {
  email: string
  name?: string
}

function isMailAddress(value: unknown): value is string | MailAddress {
  if (typeof value === "string") return value.length > 0
  if (!value || typeof value !== "object") return false
  const record = value as Record<string, unknown>
  if (typeof record.email !== "string" || record.email.length === 0) return false
  return record.name === undefined || typeof record.name === "string"
}

function isRecipient(value: unknown): boolean {
  if (isMailAddress(value)) return true
  return Array.isArray(value) && value.length > 0 && value.every(isMailAddress)
}

interface EmailSendInput {
  to: unknown
  subject: string
  text?: string
  html?: string
}

function parseInput(value: unknown): EmailSendInput | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  if (!isRecipient(record.to)) return null
  if (typeof record.subject !== "string" || record.subject.length === 0) return null
  if (record.text !== undefined && typeof record.text !== "string") return null
  if (record.html !== undefined && typeof record.html !== "string") return null
  if (record.cc !== undefined && !isRecipient(record.cc)) return null
  if (record.bcc !== undefined && !isRecipient(record.bcc)) return null
  return record as unknown as EmailSendInput
}

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  })
}

async function sendCallback(env: Env, token: string, input: EmailSendInput): Promise<void> {
  if (!env.WA_CALLBACK_URL) return
  try {
    await fetch(env.WA_CALLBACK_URL, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({
        action: "log",
        data: { to: input.to, subject: input.subject },
      }),
    })
  } catch {
    // A callback failure must not fail the email send.
  }
}

const worker = {
  async fetch(request: Request, env: Env, ctx?: ExecutionContextLike): Promise<Response> {
    if (request.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405)
    const url = new URL(request.url)
    if (url.pathname !== "/send") return jsonResponse({ error: "Not found" }, 404)
    if (!env.WA_PROVIDER_SECRET) {
      return jsonResponse({ error: "Provider secret is not configured" }, 500)
    }
    const body = await request.text()
    const signature = request.headers.get("X-WA-Signature") ?? ""
    if (!(await verifySignature(env.WA_PROVIDER_SECRET, signature, body))) {
      return jsonResponse({ error: "Invalid signature" }, 401)
    }
    let parsedBody: unknown
    try {
      parsedBody = JSON.parse(body)
    } catch {
      return jsonResponse({ error: "Invalid JSON" }, 400)
    }
    const input = parseInput(parsedBody)
    if (!input) return jsonResponse({ error: "Invalid input" }, 400)

    if (request.headers.get("X-WA-Conformance") === "1") {
      return jsonResponse({ id: `conformance-${crypto.randomUUID()}` })
    }

    const callbackToken = request.headers.get("X-WA-Callback-Token")
    if (callbackToken) {
      const pending = sendCallback(env, callbackToken, input)
      if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(pending)
      else await pending
    }

    return jsonResponse({ id: `remote-${crypto.randomUUID()}` })
  },
}

export default worker
