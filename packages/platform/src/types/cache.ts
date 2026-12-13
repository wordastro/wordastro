export interface CachePutOptions {
  ttlMs?: number
  tags?: string[]
}

export interface Cache {
  get<T>(key: string): Promise<T | null>
  put<T>(key: string, value: T, options?: CachePutOptions): Promise<void>
  delete(key: string): Promise<void>
  /** Deletes every key bound to a tag; returns the number of deleted keys. */
  purgeTag(tag: string): Promise<number>
}
