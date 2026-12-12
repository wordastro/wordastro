import { AwsClient } from "aws4fetch"
import { normalizeStorageKey } from "../shared/storage-key.ts"
import type {
  ObjectMeta,
  ObjectStorage,
  PutOptions,
  SignedUploadOptions,
  StoredObject,
} from "../types/object-storage.ts"

export interface S3StorageOptions {
  kind: "s3"
  endpoint: string
  bucket: string
  region: string
  accessKeyId: string
  secretAccessKey: string
  /** Genel okuma kökü; verilmezse `<endpoint>/<bucket>` kullanılır. */
  publicBaseUrl?: string
  /** Path-style adresleme (MinIO varsayılanı). */
  forcePathStyle?: boolean
}

function decodeXml(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
}

export function createS3Storage(options: S3StorageOptions): ObjectStorage {
  const endpoint = options.endpoint.replace(/\/+$/, "")
  const aws = new AwsClient({
    accessKeyId: options.accessKeyId,
    secretAccessKey: options.secretAccessKey,
    service: "s3",
    region: options.region,
  })
  const base = `${endpoint}/${options.bucket}`

  const objectUrl = (key: string): URL => new URL(`${base}/${encodeURI(key)}`)

  return {
    async put(key: string, data: Uint8Array, putOptions: PutOptions = {}): Promise<ObjectMeta> {
      const safeKey = normalizeStorageKey(key)
      const response = await aws.fetch(objectUrl(safeKey), {
        method: "PUT",
        headers: { "content-type": putOptions.contentType ?? "application/octet-stream" },
        body: data as unknown as BodyInit,
      })
      if (!response.ok) throw new Error(`S3 PUT ${response.status}`)
      return {
        key: safeKey,
        size: data.byteLength,
        contentType: putOptions.contentType ?? "application/octet-stream",
        etag: (response.headers.get("etag") ?? "").replace(/"/g, ""),
        uploadedAt: new Date().toISOString(),
      }
    },

    async get(key: string): Promise<StoredObject | null> {
      const safeKey = normalizeStorageKey(key)
      const response = await aws.fetch(objectUrl(safeKey))
      if (response.status === 404) return null
      if (!response.ok) throw new Error(`S3 GET ${response.status}`)
      const data = new Uint8Array(await response.arrayBuffer())
      return {
        key: safeKey,
        size: data.byteLength,
        contentType: response.headers.get("content-type") ?? "application/octet-stream",
        etag: (response.headers.get("etag") ?? "").replace(/"/g, ""),
        uploadedAt: response.headers.get("last-modified") ?? "",
        data,
      }
    },

    async head(key: string): Promise<ObjectMeta | null> {
      const safeKey = normalizeStorageKey(key)
      const response = await aws.fetch(objectUrl(safeKey), { method: "HEAD" })
      if (response.status === 404) return null
      if (!response.ok) throw new Error(`S3 HEAD ${response.status}`)
      return {
        key: safeKey,
        size: Number(response.headers.get("content-length") ?? 0),
        contentType: response.headers.get("content-type") ?? "application/octet-stream",
        etag: (response.headers.get("etag") ?? "").replace(/"/g, ""),
        uploadedAt: response.headers.get("last-modified") ?? "",
      }
    },

    async delete(key: string): Promise<void> {
      const safeKey = normalizeStorageKey(key)
      const response = await aws.fetch(objectUrl(safeKey), { method: "DELETE" })
      if (!response.ok && response.status !== 404) throw new Error(`S3 DELETE ${response.status}`)
    },

    async list(prefix = ""): Promise<ObjectMeta[]> {
      const url = new URL(base)
      url.searchParams.set("list-type", "2")
      if (prefix) url.searchParams.set("prefix", prefix)
      const response = await aws.fetch(url)
      if (!response.ok) throw new Error(`S3 LIST ${response.status}`)
      const xml = await response.text()
      const results: ObjectMeta[] = []
      for (const match of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
        const block = match[1] ?? ""
        const get = (tag: string): string => {
          const found = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(block)
          return found ? decodeXml(found[1] ?? "") : ""
        }
        results.push({
          key: get("Key"),
          size: Number(get("Size") || 0),
          contentType: "application/octet-stream",
          etag: get("ETag").replace(/"/g, ""),
          uploadedAt: get("LastModified"),
        })
      }
      return results
    },

    async signedUploadUrl(upload: SignedUploadOptions): Promise<string> {
      const safeKey = normalizeStorageKey(upload.key)
      const ttl = upload.expiresInSeconds ?? 900
      const target = objectUrl(safeKey)
      target.searchParams.set("X-Amz-Expires", String(ttl))
      const signed = await aws.sign(target, { method: "PUT", aws: { signQuery: true } })
      return signed.url
    },

    publicUrl(key: string): string {
      const safeKey = normalizeStorageKey(key)
      const baseUrl = options.publicBaseUrl ?? base
      return `${baseUrl.replace(/\/+$/, "")}/${safeKey}`
    },
  }
}
