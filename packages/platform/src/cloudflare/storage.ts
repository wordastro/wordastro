import { PlatformFeatureError } from "../shared/errors.ts"
import { normalizeStorageKey } from "../shared/storage-key.ts"
import { signUploadToken } from "../shared/upload-token.ts"
import type {
  ObjectMeta,
  ObjectStorage,
  PutOptions,
  SignedUploadOptions,
  StoredObject,
} from "../types/object-storage.ts"

export interface CloudflareStorageOptions {
  bucket?: R2Bucket
  baseUrl?: string
  uploadSecret?: string
}

function toMeta(key: string, object: R2Object): ObjectMeta {
  return {
    key,
    size: object.size,
    contentType: object.httpMetadata?.contentType ?? "application/octet-stream",
    etag: object.etag,
    uploadedAt: object.uploaded.toISOString(),
  }
}

export function createCloudflareStorage(options: CloudflareStorageOptions): ObjectStorage {
  const requireBucket = (): R2Bucket => {
    if (!options.bucket) throw new PlatformFeatureError("storage", "R2 binding yok")
    return options.bucket
  }

  return {
    async put(key: string, data: Uint8Array, putOptions: PutOptions = {}): Promise<ObjectMeta> {
      const safeKey = normalizeStorageKey(key)
      const object = await requireBucket().put(safeKey, data as unknown as ArrayBufferView, {
        httpMetadata: { contentType: putOptions.contentType ?? "application/octet-stream" },
      })
      return toMeta(safeKey, object)
    },

    async get(key: string): Promise<StoredObject | null> {
      const safeKey = normalizeStorageKey(key)
      const object = await requireBucket().get(safeKey)
      if (!object) return null
      const data = new Uint8Array(await object.arrayBuffer())
      return { ...toMeta(safeKey, object), data }
    },

    async head(key: string): Promise<ObjectMeta | null> {
      const safeKey = normalizeStorageKey(key)
      const object = await requireBucket().head(safeKey)
      return object ? toMeta(safeKey, object) : null
    },

    async delete(key: string): Promise<void> {
      await requireBucket().delete(normalizeStorageKey(key))
    },

    async list(prefix = ""): Promise<ObjectMeta[]> {
      const listed = await requireBucket().list({ prefix })
      return listed.objects
        .map((object) => toMeta(object.key, object))
        .sort((a, b) => a.key.localeCompare(b.key))
    },

    async signedUploadUrl(upload: SignedUploadOptions): Promise<string> {
      if (!options.uploadSecret) {
        throw new PlatformFeatureError("storage-upload", "uploadSecret yok")
      }
      const ttl = upload.expiresInSeconds ?? 900
      const token = await signUploadToken(
        {
          key: normalizeStorageKey(upload.key),
          contentType: upload.contentType,
          expiresAt: Date.now() + ttl * 1000,
        },
        options.uploadSecret,
      )
      return `${options.baseUrl ?? ""}/wa-api/media/upload/${token}`
    },

    publicUrl(key: string): string {
      return `${options.baseUrl ?? "/media"}/${normalizeStorageKey(key)}`
    },
  }
}
