export interface CachePutOptions {
  ttlMs?: number
  tags?: string[]
}

export interface Cache {
  get<T>(key: string): Promise<T | null>
  put<T>(key: string, value: T, options?: CachePutOptions): Promise<void>
  delete(key: string): Promise<void>
  /** Etikete bağlı tüm anahtarları siler; silinen anahtar sayısını döner. */
  purgeTag(tag: string): Promise<number>
}
