import {
  base64UrlToBytes,
  base64UrlToText,
  bytesToBase64Url,
  textToBase64Url,
} from "./base64url.ts"

export interface UploadTokenPayload {
  key: string
  contentType?: string
  expiresAt: number
}

const encoder = new TextEncoder()

async function importKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  )
}

/** `payload.signature` biçiminde HMAC-SHA256 imzalı yükleme anahtarı. */
export async function signUploadToken(
  payload: UploadTokenPayload,
  secret: string,
): Promise<string> {
  const body = textToBase64Url(JSON.stringify(payload))
  const signature = await crypto.subtle.sign("HMAC", await importKey(secret), encoder.encode(body))
  return `${body}.${bytesToBase64Url(new Uint8Array(signature))}`
}

export async function verifyUploadToken(
  token: string,
  secret: string,
  now = Date.now(),
): Promise<UploadTokenPayload | null> {
  const separator = token.lastIndexOf(".")
  if (separator <= 0) return null
  const body = token.slice(0, separator)
  const signature = token.slice(separator + 1)
  let signatureBytes: Uint8Array<ArrayBuffer>
  try {
    signatureBytes = base64UrlToBytes(signature)
  } catch {
    return null
  }
  const valid = await crypto.subtle.verify(
    "HMAC",
    await importKey(secret),
    signatureBytes,
    encoder.encode(body),
  )
  if (!valid) return null
  let payload: UploadTokenPayload
  try {
    payload = JSON.parse(base64UrlToText(body)) as UploadTokenPayload
  } catch {
    return null
  }
  if (typeof payload.expiresAt !== "number" || payload.expiresAt <= now) return null
  return payload
}
