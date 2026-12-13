export interface ObjectMeta {
  key: string
  size: number
  contentType: string
  etag: string
  uploadedAt: string
}

export interface StoredObject extends ObjectMeta {
  data: Uint8Array
}

export interface PutOptions {
  contentType?: string
  metadata?: Record<string, string>
}

export interface SignedUploadOptions {
  key: string
  contentType?: string
  expiresInSeconds?: number
}

export interface ObjectStorage {
  put(key: string, data: Uint8Array, options?: PutOptions): Promise<ObjectMeta>
  get(key: string): Promise<StoredObject | null>
  head(key: string): Promise<ObjectMeta | null>
  delete(key: string): Promise<void>
  list(prefix?: string): Promise<ObjectMeta[]>
  /** Signed URL for the upload flow; `/wa-api/media/upload/<token>` on the disk profile. */
  signedUploadUrl(options: SignedUploadOptions): Promise<string>
  publicUrl(key: string): string
}
