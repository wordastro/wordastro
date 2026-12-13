export type AppFactory<T> = () => Promise<T>

/**
 * Builds a value once and caches the successful promise.
 * A failed attempt clears the cache, so the next caller retries.
 */
export function createLazyApp<T>(factory: AppFactory<T>): () => Promise<T> {
  let pending: Promise<T> | null = null
  return () => {
    if (pending) return pending
    const attempt = Promise.resolve()
      .then(factory)
      .catch((error: unknown) => {
        if (pending === attempt) pending = null
        throw error
      })
    pending = attempt
    return attempt
  }
}
