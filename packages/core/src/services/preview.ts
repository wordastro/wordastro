// Preview links (docs/05 §10): HMAC-SHA256 tokens over `{ cid, exp, iat }`.
import { options } from "@wa/db"
import type { Platform } from "@wa/platform"
import { eq } from "drizzle-orm"
import { z } from "zod"
import { notFound, parseInput, type ServiceContext } from "./context.ts"
import { assertCanEdit, loadEntry } from "./entry-access.ts"

export interface PreviewPayload {
  /** `collection:id` of the only entry the token unlocks. */
  cid: string
  /** Expiry and issue time in Unix seconds. */
  exp: number
  iat: number
}

const SECRET_OPTION = "wa:preview_secret"
const MAX_SECONDS = 7 * 24 * 3600
const UNIT_SECONDS: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400, w: 604800 }
const encoder = new TextEncoder()

const toBase64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "")
const fromBase64Url = (text: string) =>
  Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))

/** `WA_PREVIEW_SECRET`, else the stored `wa:preview_secret`, created once on first use. */
async function previewSecret(platform: Platform): Promise<string> {
  const fromEnv = await platform.secrets.get("WA_PREVIEW_SECRET")
  if (fromEnv) return fromEnv
  const db = platform.db.client
  const read = async () =>
    (await db.select().from(options).where(eq(options.key, SECRET_OPTION)))[0]?.value
  const stored = await read()
  if (typeof stored === "string") return stored
  const fresh = toBase64Url(crypto.getRandomValues(new Uint8Array(32)))
  await db
    .insert(options)
    .values({ key: SECRET_OPTION, value: fresh, autoload: false })
    .onConflictDoNothing()
  // A concurrent first use may have won the insert; everyone signs with the stored value.
  return String(await read())
}

async function hmacKey(platform: Platform): Promise<CryptoKey> {
  const secret = encoder.encode(await previewSecret(platform))
  return crypto.subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ])
}

export async function signPreviewToken(
  platform: Platform,
  cid: string,
  seconds: number,
  now = Date.now(),
): Promise<string> {
  const iat = Math.floor(now / 1000)
  const payload: PreviewPayload = { cid, iat, exp: iat + Math.min(seconds, MAX_SECONDS) }
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)))
  const signature = await crypto.subtle.sign("HMAC", await hmacKey(platform), encoder.encode(body))
  return `${body}.${toBase64Url(new Uint8Array(signature))}`
}

/** The payload of a valid, unexpired token; `null` for anything else. */
export async function verifyPreviewToken(
  platform: Platform,
  token: string,
  now = Date.now(),
): Promise<PreviewPayload | null> {
  const [body, signature, extra] = token.split(".")
  if (!body || !signature || extra !== undefined) return null
  try {
    const valid = await crypto.subtle.verify(
      "HMAC",
      await hmacKey(platform),
      fromBase64Url(signature),
      encoder.encode(body),
    )
    if (!valid) return null
    const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(body))) as PreviewPayload
    if (typeof payload.cid !== "string" || typeof payload.exp !== "number") return null
    return payload.exp > Math.floor(now / 1000) ? payload : null
  } catch {
    return null
  }
}

export const previewUrlSchema = z.object({
  /** `30m`, `12h`, `7d`…; capped at 7 days. */
  expiresIn: z
    .string()
    .regex(/^[1-9]\d{0,6}[smhdw]$/)
    .default("1h"),
})

/** Signs a preview link for one entry; the editor needs edit rights on it. */
export async function createPreviewUrl(
  ctx: ServiceContext,
  collection: string,
  id: string,
  input: z.input<typeof previewUrlSchema> = {},
): Promise<{ url: string; token: string; expiresAt: string }> {
  const { expiresIn } = parseInput(previewUrlSchema, input)
  const row = await loadEntry(ctx, id)
  if (row.collection !== collection) throw notFound("Entry")
  assertCanEdit(ctx, row)
  const seconds = Number(expiresIn.slice(0, -1)) * (UNIT_SECONDS[expiresIn.slice(-1)] ?? 1)
  const now = Date.now()
  const token = await signPreviewToken(ctx.platform, `${collection}:${id}`, seconds, now)
  const exp = Math.floor(now / 1000) + Math.min(seconds, MAX_SECONDS)
  // Plain permalink form (`/?p=`), like classic blog previews; the site resolves it to the entry.
  const url = `/?p=${encodeURIComponent(id)}&_preview=${encodeURIComponent(token)}`
  return { url, token, expiresAt: new Date(exp * 1000).toISOString() }
}
