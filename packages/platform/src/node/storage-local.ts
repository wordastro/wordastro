import { createHash } from "node:crypto"
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises"
import { dirname, join, relative } from "node:path"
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

export interface LocalStorageOptions {
  kind: "local"
  dir: string
  /** Root of signed upload URLs (for example `https://site.example`). */
  baseUrl?: string
  /** `publicUrl` root; defaults to `/media`. */
  publicBaseUrl?: string
  uploadSecret?: string
  uploadTtlSeconds?: number
}

interface MetaFile {
  contentType: string
  etag: string
  uploadedAt: string
}

function hash(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex")
}

export function createLocalStorage(options: LocalStorageOptions): ObjectStorage {
  const root = options.dir
  const metaDir = join(root, ".wa-meta")
  const publicBase = options.publicBaseUrl ?? "/media"

  const metaPath = (key: string): string => join(metaDir, `${encodeURIComponent(key)}.json`)

  const readMeta = async (key: string): Promise<MetaFile> => {
    try {
      return JSON.parse(await readFile(metaPath(key), "utf8")) as MetaFile
    } catch {
      return { contentType: "application/octet-stream", etag: "", uploadedAt: "" }
    }
  }

  const toMeta = async (key: string): Promise<ObjectMeta | null> => {
    const safeKey = normalizeStorageKey(key)
    try {
      const info = await stat(join(root, safeKey))
      const meta = await readMeta(safeKey)
      return {
        key: safeKey,
        size: info.size,
        contentType: meta.contentType,
        etag: meta.etag,
        uploadedAt: meta.uploadedAt || info.mtime.toISOString(),
      }
    } catch {
      return null
    }
  }

  return {
    async put(key: string, data: Uint8Array, putOptions: PutOptions = {}): Promise<ObjectMeta> {
      const safeKey = normalizeStorageKey(key)
      const target = join(root, safeKey)
      await mkdir(dirname(target), { recursive: true })
      await mkdir(metaDir, { recursive: true })
      await writeFile(target, data)
      const meta: MetaFile = {
        contentType: putOptions.contentType ?? "application/octet-stream",
        etag: hash(data),
        uploadedAt: new Date().toISOString(),
      }
      await writeFile(metaPath(safeKey), JSON.stringify(meta))
      return { key: safeKey, size: data.byteLength, ...meta }
    },

    async get(key: string): Promise<StoredObject | null> {
      const meta = await toMeta(key)
      if (!meta) return null
      const data = new Uint8Array(await readFile(join(root, meta.key)))
      return { ...meta, data }
    },

    async head(key: string): Promise<ObjectMeta | null> {
      return toMeta(key)
    },

    async delete(key: string): Promise<void> {
      const safeKey = normalizeStorageKey(key)
      await rm(join(root, safeKey), { force: true })
      await rm(metaPath(safeKey), { force: true })
    },

    async list(prefix = ""): Promise<ObjectMeta[]> {
      await mkdir(root, { recursive: true })
      const entries = await readdir(root, { recursive: true, withFileTypes: true })
      const keys = entries
        .filter((entry) => entry.isFile())
        .map((entry) => relative(root, join(entry.parentPath, entry.name)).replaceAll("\\", "/"))
      const results: ObjectMeta[] = []
      for (const key of keys) {
        if (!key || key.startsWith(".wa-meta")) continue
        if (prefix && !key.startsWith(prefix)) continue
        const meta = await toMeta(key)
        if (meta) results.push(meta)
      }
      return results.sort((a, b) => a.key.localeCompare(b.key))
    },

    async signedUploadUrl(upload: SignedUploadOptions): Promise<string> {
      if (!options.uploadSecret) {
        throw new PlatformFeatureError("storage-upload", "uploadSecret yok")
      }
      const ttl = upload.expiresInSeconds ?? options.uploadTtlSeconds ?? 900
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
      return `${publicBase}/${normalizeStorageKey(key)}`
    },
  }
}
