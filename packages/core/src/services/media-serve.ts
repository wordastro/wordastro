import { media } from "@wa/db"
import type { Platform } from "@wa/platform"
import { eq } from "drizzle-orm"

/** Streams a library file; only keys that belong to a media row are served. */
export async function serveMedia(platform: Platform, key: string): Promise<Response> {
  const [row] = await platform.db.client.select().from(media).where(eq(media.storageKey, key))
  const object = row ? await platform.storage.get(row.storageKey) : null
  if (!row || !object) return new Response("Not found", { status: 404 })
  return new Response(object.data as unknown as BodyInit, {
    headers: {
      "content-type": row.mime,
      "content-length": String(object.data.byteLength),
      "x-content-type-options": "nosniff",
      // Files never change under a key (each upload gets a new one).
      "cache-control": "public, max-age=31536000, immutable",
      "content-security-policy": "default-src 'none'; sandbox",
      ...(object.etag ? { etag: `"${object.etag}"` } : {}),
    },
  })
}
