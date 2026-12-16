// HMAC-SHA256 request signing for remote providers (docs/10 provider.md §3.2, §17).
// Web Crypto only so the same code runs on Workers and Node 20+.
import { ProviderError } from "../contracts/types.ts"

export const MAX_CLOCK_SKEW_SECONDS = 300

const encoder = new TextEncoder()

async function importKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  )
}

/** HMAC-SHA256 over a UTF-8 message as raw bytes. */
export async function hmacSha256(secret: string, message: string): Promise<Uint8Array> {
  const signature = await crypto.subtle.sign(
    "HMAC",
    await importKey(secret),
    encoder.encode(message),
  )
  return new Uint8Array(signature)
}

export function toHex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("")
}

export function fromHex(value: string): Uint8Array | null {
  if (value.length === 0 || value.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(value)) return null
  const bytes = new Uint8Array(value.length / 2)
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16)
  }
  return bytes
}

/** Constant-time byte comparison. */
export function constantTimeEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false
  let difference = 0
  for (let index = 0; index < left.length; index += 1) {
    difference |= (left[index] ?? 0) ^ (right[index] ?? 0)
  }
  return difference === 0
}

/** Signs `${timestamp}.${body}` and returns lowercase hex. */
export async function signBody(
  secret: string,
  timestamp: number | string,
  body: string,
): Promise<string> {
  return toHex(await hmacSha256(secret, `${timestamp}.${body}`))
}

function invalidSignature(): ProviderError {
  return new ProviderError("PROVIDER_SIGNATURE_INVALID", "Invalid provider signature")
}

function parseHeader(header: string): { timestamp: number; signature: string } | null {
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

/**
 * Verifies `t=<unix>,v1=<hex>` against the body. Rejects missing/malformed headers,
 * clock skew over 300 s, and wrong signatures with PROVIDER_SIGNATURE_INVALID.
 */
export async function verifySignature(
  secret: string,
  header: string,
  body: string,
  now: number | Date = Math.floor(Date.now() / 1000),
): Promise<true> {
  const parsed = parseHeader(header)
  if (!parsed) throw invalidSignature()
  const nowSeconds = now instanceof Date ? Math.floor(now.getTime() / 1000) : now
  if (Math.abs(nowSeconds - parsed.timestamp) > MAX_CLOCK_SKEW_SECONDS) throw invalidSignature()
  const expected = await hmacSha256(secret, `${parsed.timestamp}.${body}`)
  const provided = fromHex(parsed.signature)
  if (!provided || !constantTimeEqual(expected, provided)) throw invalidSignature()
  return true
}
